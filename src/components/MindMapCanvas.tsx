import { useCallback, useState, useRef, useEffect } from 'react'
import ReactFlow, {
  addEdge, Background, Controls, MiniMap, Handle, Position,
  useNodesState, useEdgesState, type Connection, type Node, type NodeProps,
} from 'reactflow'
import 'reactflow/dist/style.css'
import './reactflow.css'
import { Plus, Trash2, ImageDown } from 'lucide-react'
import type { MindMap } from '../types'

interface Props {
  mindmap: MindMap
  onChange: (mm: MindMap) => void
  /** False = mode lihat: canvas tetap bisa digeser/diperbesar, tapi node tidak bisa diubah. */
  editable?: boolean
}

const colorOptions = ['#6366f1', '#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ec4899', '#64748b']

type LinkPick = { nodeId: string; handleId: string }

function LinkNode({ data, selected }: NodeProps) {
  const editable = data.__editable !== false
  return (
    <>
      {editable && <Handle
        type="source"
        position={Position.Right}
        id="out"
        onClick={(e) => { e.stopPropagation(); data.__onHandleClick?.('out') }}
        isConnectable
        className={data.__linkFrom ? '!bg-indigo-200 ring-2 ring-indigo-500 ring-offset-1' : ''}
      />}
      {editable && <Handle
        type="target"
        position={Position.Left}
        id="in"
        onClick={(e) => { e.stopPropagation(); data.__onHandleClick?.('in') }}
        isConnectable
        className={data.__linkFrom && data.__linkFrom.nodeId !== data.id ? '!bg-emerald-300 ring-2 ring-emerald-500 ring-offset-1' : ''}
      />}
      <div className={selected ? 'outline outline-2 outline-indigo-400 outline-offset-2 rounded-xl' : ''}>{data.label}</div>
    </>
  )
}

const nodeTypes = { linkNode: LinkNode }

export function MindMapCanvas({ mindmap, onChange, editable = true }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState(
    (mindmap.nodes || []).map((n) => ({
      id: n.id,
      type: 'linkNode',
      position: n.position,
      data: { label: n.data.label },
      style: { background: n.data.color || '#6366f1', color: '#fff', border: 'none', borderRadius: 12, padding: 8 },
    })),
  )
  const [edges, setEdges, onEdgesChange] = useEdgesState(
    (mindmap.edges || []).map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label, animated: e.animated }))
  )
  const [selected, setSelected] = useState<string | null>(null)
  const nodesRef = useRef(nodes)
  const edgesRef = useRef(edges)
  useEffect(() => { nodesRef.current = nodes }, [nodes])
  useEffect(() => { edgesRef.current = edges }, [edges])
  const [label, setLabel] = useState('')
  const [color, setColor] = useState(colorOptions[0])
  const [linkFrom, setLinkFrom] = useState<LinkPick | null>(null)
  const linkFromRef = useRef<LinkPick | null>(null)
  linkFromRef.current = linkFrom

  const handleClick = useCallback((nodeId: string, handleId: string) => {
    if (!editable) return
    const cur = linkFromRef.current
    if (!cur) {
      setLinkFrom({ nodeId, handleId })
      return
    }
    if (cur.nodeId === nodeId) {
      setLinkFrom(null)
      return
    }
    const edge: Connection = cur.handleId === 'in'
      ? { source: nodeId, target: cur.nodeId, sourceHandle: handleId === 'in' ? 'out' : handleId, targetHandle: cur.handleId }
      : { source: cur.nodeId, target: nodeId, sourceHandle: cur.handleId, targetHandle: handleId }
    setEdges((eds) => addEdge({ ...edge, animated: true }, eds))
    setLinkFrom(null)
  }, [setEdges, editable])

  const withLinkData = useCallback((ns: Node[]) => ns.map((n) => ({
    ...n,
    data: { ...n.data, __onHandleClick: (h: string) => handleClick(n.id, h), __linkFrom: linkFrom, __editable: editable },
    type: 'linkNode',
  })), [handleClick, linkFrom, editable])

  // Propagate internal React Flow state to parent without calling setState during render.
  useEffect(() => {
    const mm: MindMap = {
      nodes: nodes.map((n) => ({
        id: n.id,
        position: n.position,
        data: { label: String(n.data?.label ?? ''), color: (n.style as any)?.background },
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label as string | undefined,
        animated: e.animated,
      })),
    }
    onChange(mm)
  }, [nodes, edges, onChange])

  const onConnect = useCallback((params: Connection) => {
    setEdges((eds) => addEdge({ ...params, animated: true }, eds))
  }, [setEdges])

  const addNode = () => {
    const id = crypto.randomUUID()
    const newNode: Node = {
      id,
      type: 'linkNode',
      position: { x: 200 + Math.random() * 200, y: 200 + Math.random() * 200 },
      data: { label: label || 'Node baru' },
      style: { background: color, color: '#fff', border: 'none', borderRadius: 12, padding: 8 },
    }
    setNodes((ns) => [...ns, newNode])
    setLabel('')
  }

  const removeSelected = () => {
    if (!selected) return
    setNodes((ns) => ns.filter((n) => n.id !== selected))
    setEdges((es) => es.filter((e) => e.source !== selected && e.target !== selected))
    setSelected(null)
  }

  const updateSelectedLabel = (val: string) => {
    setNodes((ns) => ns.map((n) => n.id === selected ? { ...n, data: { ...n.data, label: val } } : n))
  }

  const updateSelectedColor = (c: string) => {
    setNodes((ns) => ns.map((n) => n.id === selected ? { ...n, style: { ...(n.style || {}), background: c } } : n))
    setColor(c)
  }

  const onNodeClick = (_: any, node: Node) => {
    if (!editable) return
    setSelected(node.id)
    setLabel(String(node.data?.label ?? ''))
    setColor(String((node.style as any)?.background ?? colorOptions[0]))
  }

  const onPaneClick = () => { if (editable) { setSelected(null); setLinkFrom(null) } }

  const onNodeDragStop = () => {
    // state already updated via onNodesChange; effect syncs.
  }

  const wrapRef = useRef<HTMLDivElement>(null)
  const [imgError, setImgError] = useState<string | null>(null)
  const [imgBusy, setImgBusy] = useState(false)
  const downloadPng = async () => {
    const el = wrapRef.current
    if (!el) return
    setImgBusy(true)
    setImgError(null)
    try {
      const { toPng } = await import('html-to-image')
      const dataUrl = await toPng(el, { pixelRatio: 2, cacheBust: true })
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = 'peta-alur.png'
      a.click()
    } catch {
      setImgError('Gagal membuat gambar PNG. Coba lagi.')
    } finally {
      setImgBusy(false)
    }
  }

  return (
    <div className="flex flex-col h-full">
      {editable ? (
      <div className="flex flex-wrap items-center gap-2 p-2 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label node"
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        />
        <div className="flex gap-1">
          {colorOptions.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-slate-900 dark:border-white' : 'border-transparent'}`}
              style={{ background: c }}
            />
          ))}
        </div>
        <button onClick={addNode} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500 text-white text-sm">
          <Plus className="w-4 h-4" /> Tambah Node
        </button>
        <button onClick={() => void downloadPng()} disabled={imgBusy} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-stone-700 text-sm hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-700 dark:text-stone-100 dark:hover:bg-slate-600">
          <ImageDown className="w-4 h-4" /> {imgBusy ? 'Membuat gambar…' : 'Unduh gambar'}
        </button>
        {selected && (
          <>
            <input
              value={label}
              onChange={(e) => { setLabel(e.target.value); updateSelectedLabel(e.target.value) }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              placeholder="Edit label"
            />
            <div className="flex gap-1">
              {colorOptions.map((c) => (
                <button
                  key={c}
                  onClick={() => updateSelectedColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-slate-900 dark:border-white' : 'border-transparent'}`}
                  style={{ background: c }}
                />
              ))}
            </div>
            <button onClick={removeSelected} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-500 text-white text-sm">
              <Trash2 className="w-4 h-4" /> Hapus
            </button>
          </>
        )}
        <span className="ml-auto text-xs text-slate-500">
          {linkFrom ? 'Klik titik kedua di node lain untuk menghubungkan. Klik titik yang sama untuk membatalkan.' : 'Klik node untuk edit. Klik titik node, lalu klik titik node lain untuk menghubungkan.'}
        </span>
      </div>
      ) : (
        <p className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50">Mode lihat. Klik ikon pensil di kanan atas untuk mengedit peta.</p>
      )}
      {imgError && <p className="px-3 py-1 text-xs text-red-600" role="alert">{imgError}</p>}
      <div className="flex-1" ref={wrapRef}>
        <ReactFlow
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          onNodeDragStop={onNodeDragStop}
          nodes={withLinkData(nodes)}
          nodeTypes={nodeTypes}
          nodesDraggable={editable}
          nodesConnectable={editable}
          fitView
        >
          <Background />
          <Controls />
          <MiniMap />
        </ReactFlow>
      </div>
    </div>
  )
}