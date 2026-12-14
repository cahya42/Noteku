import { useCallback, useEffect, useState } from 'react'
import { getAllFolders, saveFolder } from '../lib/db'

export function useFolders() {
  const [folders, setFolders] = useState<string[]>([])

  const refresh = useCallback(async () => {
    setFolders(await getAllFolders())
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const addFolder = useCallback(async (name: string) => {
    const clean = name.trim()
    if (!clean) return
    await saveFolder(clean)
    await refresh()
  }, [refresh])

  return { folders, addFolder, refresh }
}
