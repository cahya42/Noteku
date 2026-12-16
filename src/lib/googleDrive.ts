const FILE_NAME = 'noteku-sync.json'
const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

export interface DriveFile {
  id: string
  modifiedTime?: string
  size?: string
}

export class DriveAuthError extends Error {}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` }
}

async function check(response: Response): Promise<Response> {
  if (response.status === 401) throw new DriveAuthError('Izin Google berakhir. Masuk lagi.')
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`Google Drive gagal (${response.status}). ${text.slice(0, 160)}`)
  }
  return response
}

export async function findSyncFile(token: string): Promise<DriveFile | null> {
  const query = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`)
  const url = `${API}?spaces=drive&q=${query}&fields=files(id,modifiedTime,size)&orderBy=modifiedTime desc&pageSize=1`
  const response = await check(await fetch(url, { headers: authHeaders(token) }))
  const data = (await response.json()) as { files?: DriveFile[] }
  return data.files?.[0] ?? null
}

export async function downloadSyncFile(token: string, id: string): Promise<string> {
  const response = await check(
    await fetch(`${API}/${encodeURIComponent(id)}?alt=media`, { headers: authHeaders(token) })
  )
  return response.text()
}

// Resumable upload also works for large note files with photo data URLs.
export async function uploadSyncFile(token: string, id: string | null, body: string): Promise<DriveFile> {
  const method = id ? 'PATCH' : 'POST'
  const url = id
    ? `${UPLOAD}/${encodeURIComponent(id)}?uploadType=resumable&fields=id,modifiedTime`
    : `${UPLOAD}?uploadType=resumable&fields=id,modifiedTime`
  const init = await check(
    await fetch(url, {
      method,
      headers: {
        ...authHeaders(token),
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/json',
        'X-Upload-Content-Length': String(new Blob([body]).size),
      },
      body: JSON.stringify({ name: FILE_NAME, mimeType: 'application/json' }),
    })
  )
  const location = init.headers.get('Location')
  if (!location) throw new Error('Google Drive tidak memberi alamat unggah.')

  const upload = await check(
    await fetch(location, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
  )
  return (await upload.json()) as DriveFile
}
