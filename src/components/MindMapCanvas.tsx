import { useCallback, useState, useRef, useEffect } from 'react'
import ReactFlow, {
  addEdge, Background, Controls, MiniMap,
  useNodesState, useEdgesState, type Connection, type Node,
} from 'reactflow'
import 'reactflow/dist/style.css'
import './reactflow.css'
import { Plus, Trash2 } from 'lucide-react'
import type { MindMap } from '../types'

interface Props {
  mindmap: MindMap
  onChange: (mm: MindMap) => void
}

const colorOptions = ['#6366f1', '#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ec4899', '#64748b']

export function MindMapCanvas({ mindmap, onChange }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState(
    (mindmap.nodes || []).map((n) => ({
      id: n.id,
      type: 'default',
      position: n.position,
      data: { label: n.data.label },
      style: { background: n.data.color || '#6366f1', color: '#fff', border: 'none', borderRadius: 12, padding: 8 },
    }))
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
    setSelected(node.id)
    setLabel(String(node.data?.label ?? ''))
    setColor(String((node.style as any)?.background ?? colorOptions[0]))
  }

  const onPaneClick = () => setSelected(null)

  const onNodeDragStop = () => {
    // state already updated via onNodesChange; effect syncs.
  }

  return (
    <div className="flex flex-col h-full">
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
        <span className="text-xs text-slate-500 ml-auto">Klik node untuk edit. Seret untuk hubungkan.</span>
      </div>
      <div className="flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          onNodeDragStop={onNodeDragStop}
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