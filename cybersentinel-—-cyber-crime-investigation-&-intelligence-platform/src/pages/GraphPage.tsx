import { useEffect, useRef, useState } from 'react';
import cytoscape, { type Core, type NodeSingular } from 'cytoscape';
import { Search, ZoomIn, ZoomOut, Maximize2, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api/client';
import { ENTITY_TYPE_LABELS, type PageId } from '../types';

interface GraphPageProps {
  onNavigate: (page: PageId, firId?: number) => void;
}

interface GraphPayload {
  nodes: { data: Record<string, unknown> }[];
  edges: { data: Record<string, unknown> }[];
  stats: { firs: number; evidence: number; entities: number; links: number };
}

export function GraphPage({ onNavigate }: GraphPageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  const [graphData, setGraphData] = useState<GraphPayload | null>(null);
  const [entityType, setEntityType] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<Record<string, unknown> | null>(null);
  const [connectedFirs, setConnectedFirs] = useState<{ id: number; firNumber: string }[]>([]);

  const fetchGraph = (queryOverride?: string) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (entityType) params.set('entity_type', entityType);
    const activeQ = queryOverride !== undefined ? queryOverride : searchQuery;
    if (activeQ.trim()) {
      if (/^FIR-\d+$/i.test(activeQ.trim())) {
        params.set('fir_number', activeQ.trim().toUpperCase());
      } else {
        params.set('q', activeQ.trim());
      }
    }

    apiFetch<GraphPayload>(`/api/graph?${params.toString()}`)
      .then((res) => {
        setGraphData(res);
        setSelectedNode(null);
        setConnectedFirs([]);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchGraph();
  }, [entityType]);

  useEffect(() => {
    if (!containerRef.current || !graphData) return;

    if (cyRef.current) {
      cyRef.current.destroy();
      cyRef.current = null;
    }

    const cy = cytoscape({
      container: containerRef.current,
      elements: [...graphData.nodes, ...graphData.edges],
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            color: '#E2E8F0',
            'font-size': '10px',
            'font-family': 'JetBrains Mono, monospace',
            'text-valign': 'bottom',
            'text-margin-y': 5,
            'text-background-color': '#060B14',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            'border-width': 1.5,
          },
        },
        {
          selector: 'node[nodeType="FIR"]',
          style: {
            shape: 'hexagon',
            width: 34,
            height: 34,
            'background-color': '#10B981',
            'border-color': '#6EE7B7',
            'font-weight': 'bold',
          },
        },
        {
          selector: 'node[nodeType="EVIDENCE"]',
          style: {
            shape: 'round-rectangle',
            width: 24,
            height: 24,
            'background-color': '#06B6D4',
            'border-color': '#67E8F9',
          },
        },
        {
          selector: 'node[nodeType="ENTITY"]',
          style: {
            shape: 'ellipse',
            width: 22,
            height: 22,
            'background-color': '#F59E0B',
            'border-color': '#FCD34D',
          },
        },
        {
          selector: 'node[entityType="UPI_ID"]',
          style: { shape: 'diamond', 'background-color': '#EC4899', 'border-color': '#F9A8D4' },
        },
        {
          selector: 'node[entityType="PHONE"]',
          style: { shape: 'ellipse', 'background-color': '#F59E0B', 'border-color': '#FCD34D' },
        },
        {
          selector: 'node[entityType="IP_ADDRESS"], node[entityType="URL"]',
          style: { shape: 'triangle', 'background-color': '#38BDF8', 'border-color': '#BAE6FD' },
        },
        {
          selector: 'node[entityType="BANK_ACCOUNT"], node[entityType="IFSC"], node[entityType="TRANSACTION_ID"]',
          style: { shape: 'pentagon', 'background-color': '#A855F7', 'border-color': '#D8B4FE' },
        },
        {
          selector: 'node[entityType="IMEI"], node[entityType="EMAIL"]',
          style: { shape: 'star', 'background-color': '#FB7185', 'border-color': '#FECDD3' },
        },
        {
          selector: 'edge',
          style: {
            width: 1.4,
            'line-color': '#334155',
            'target-arrow-color': '#475569',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-size': '8px',
            color: '#64748B',
            'text-rotation': 'autorotate',
          },
        },
        {
          selector: 'node.highlighted',
          style: {
            'border-width': 3,
            'border-color': '#FFFFFF',
          },
        },
        {
          selector: 'node.dimmed',
          style: {
            opacity: 0.25,
          },
        },
        {
          selector: 'edge.highlighted',
          style: {
            'line-color': '#10B981',
            'target-arrow-color': '#10B981',
            width: 2.5,
          },
        },
        {
          selector: 'edge.dimmed',
          style: {
            opacity: 0.15,
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        nodeRepulsion: () => 9500,
        idealEdgeLength: () => 85,
        padding: 30,
      },
    });

    cy.on('tap', 'node', (evt) => {
      const node = evt.target as NodeSingular;
      const data = node.data() as Record<string, unknown>;
      setSelectedNode(data);

      cy.elements().removeClass('highlighted dimmed');
      const neighborhood = node.closedNeighborhood();
      // Also expand 2-hop neighbors so Entity -> Evidence -> FIR highlights connected FIRs!
      const twoHop = neighborhood.closedNeighborhood();
      cy.elements().not(twoHop).addClass('dimmed');
      twoHop.addClass('highlighted');

      const firNodes = twoHop
        .nodes('[nodeType="FIR"]')
        .map((fn) => ({
          id: Number(String(fn.id()).replace('FIR-', '')),
          firNumber: String(fn.data('firNumber')),
        }));
      setConnectedFirs(firNodes);
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        cy.elements().removeClass('highlighted dimmed');
        setSelectedNode(null);
        setConnectedFirs([]);
      }
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [graphData]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Interactive Relationship Graph
          </h2>
          <p className="text-sm text-slate-400">
            Explore real database links across FIRs, evidence exhibits, and extracted threat entities
          </p>
        </div>

        {graphData && (
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-400">
            <span>{graphData.stats.firs} FIRs</span>
            <span>·</span>
            <span>{graphData.stats.evidence} Evidence</span>
            <span>·</span>
            <span>{graphData.stats.entities} Entities</span>
            <span>·</span>
            <span>{graphData.stats.links} Edges</span>
          </div>
        )}
      </div>

      {/* Filter & Controls Toolbar */}
      <div className="p-4 rounded-xl bg-[#0B1220] border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchGraph()}
            placeholder="Search FIR (e.g. FIR-1001) or entity value..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#060B14] border border-slate-700/80 text-xs text-slate-100"
          />
        </div>

        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700/80 text-xs text-slate-200"
        >
          <option value="">All Entity Types</option>
          {Object.entries(ENTITY_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => fetchGraph()}
          className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
        >
          Apply
        </button>

        <button
          type="button"
          onClick={() => {
            setSearchQuery('');
            setEntityType('');
            fetchGraph('');
          }}
          className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs hover:bg-slate-700"
        >
          Reset
        </button>

        <div className="flex items-center gap-1 ml-auto">
          <button
            type="button"
            onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() || 1) * 1.25)}
            title="Zoom In"
            className="p-2 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() || 1) * 0.8)}
            title="Zoom Out"
            className="p-2 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.fit(undefined, 30)}
            title="Fit Graph"
            className="p-2 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.layout({ name: 'cose', animate: false, padding: 30 }).run()}
            title="Relayout"
            className="p-2 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Graph Canvas + Inspector Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 relative rounded-xl bg-[#070D18] border border-slate-800/90 overflow-hidden h-[560px]">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#060B14]/70 text-xs text-slate-300">
              Loading relationship topology...
            </div>
          )}
          <div ref={containerRef} className="w-full h-full" />
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 flex flex-col justify-between space-y-5">
          <div>
            <h3 className="font-display text-sm font-semibold text-white mb-3">
              Node & Link Inspector
            </h3>

            {!selectedNode ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Click any FIR, Evidence Exhibit, or Entity node in the graph to inspect forensic
                attributes and highlight connected FIR dossiers.
              </p>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-lg bg-[#060B14] border border-slate-800 space-y-2">
                  <p className="text-slate-400">
                    Node Type:{' '}
                    <span className="font-semibold text-emerald-400">
                      {String(selectedNode.nodeType)}
                    </span>
                  </p>
                  <p className="font-mono text-sm font-semibold text-white break-all">
                    {String(selectedNode.fullValue || selectedNode.label)}
                  </p>
                  {selectedNode.nodeType === 'FIR' && (
                    <>
                      <p className="text-slate-300">Category: {String(selectedNode.subType)}</p>
                      <p className="text-slate-400">
                        Priority: {String(selectedNode.priority)} · Status:{' '}
                        {String(selectedNode.status)}
                      </p>
                      <p className="text-slate-400">Location: {String(selectedNode.location)}</p>
                    </>
                  )}
                  {selectedNode.nodeType === 'EVIDENCE' && (
                    <>
                      <p className="text-slate-300">File: {String(selectedNode.filename)}</p>
                      <p className="text-slate-400">State: {String(selectedNode.subType)}</p>
                      <p className="font-mono text-[11px] text-slate-500 break-all">
                        SHA-256: {String(selectedNode.sha256)}
                      </p>
                    </>
                  )}
                  {selectedNode.nodeType === 'ENTITY' && (
                    <>
                      <p className="text-slate-300">
                        Entity Class:{' '}
                        {ENTITY_TYPE_LABELS[String(selectedNode.entityType)] ||
                          String(selectedNode.entityType)}
                      </p>
                      <p className="text-slate-400">
                        Extraction Stage: {String(selectedNode.stage)} · Occurrences:{' '}
                        <span className="font-mono text-cyan-400">
                          {String(selectedNode.sharedCount)}
                        </span>
                      </p>
                    </>
                  )}
                </div>

                {connectedFirs.length > 0 && (
                  <div>
                    <p className="text-slate-400 mb-2 font-medium">
                      Highlighted Connected FIRs ({connectedFirs.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {connectedFirs.map((cf) => (
                        <button
                          key={cf.id}
                          type="button"
                          onClick={() => onNavigate('fir-detail', cf.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono hover:bg-emerald-500/25"
                        >
                          {cf.firNumber}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Legend */}
          <div className="pt-4 border-t border-slate-800/80 space-y-2 text-[11px] text-slate-400">
            <p className="font-medium text-slate-300">Node Legend</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-emerald-500 inline-block" />
                <span>FIR Case (Hexagon)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-cyan-500 inline-block" />
                <span>Evidence (Rect)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-pink-500 inline-block" />
                <span>UPI ID (Diamond)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-amber-500 rounded-full inline-block" />
                <span>Phone (Circle)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-sky-400 inline-block" />
                <span>IP / URL (Triangle)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-purple-500 inline-block" />
                <span>Bank / IFSC / TXN</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
