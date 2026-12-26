import { useState } from 'react'
import { act } from '../lib/track'

export function Share({ text, what }: { text: string; what: string }) {
  const [done, set] = useState('')
  const go = async () => {
    act('share', what)
    const url = location.href
    if (navigator.share) { try { await navigator.share({ title: 'Ten Thousand Seasons', text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
    try { await navigator.clipboard.writeText(`${text} ${url}`); set('Copied. Paste it anywhere.') } catch { set(`Copy this: ${text} ${url}`) }
  }
  return <div className="share"><p>{text}</p><button className="btn" onClick={go}>Share this forecast</button><span role="status">{done}</span></div>
}
