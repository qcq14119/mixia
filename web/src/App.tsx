import { useState, useEffect } from 'react'
import { api, setOnLocked, getToken, setToken } from './api'
import { ToastProvider, useToast } from './Toast'
import UnlockScreen from './components/UnlockScreen'
import Workspace from './vault/Workspace'

function Main() {
  const [screen, setScreen] = useState<'loading' | 'error' | 'setup' | 'unlock' | 'vault'>('loading')
  const toast = useToast()
  useEffect(() => {
    setOnLocked(() => {
      setScreen('unlock')
      toast.info('会话已过期，请重新解锁')
    })
  }, [toast])
  useEffect(() => {
    if (screen !== 'loading' && screen !== 'vault') return
    let active = true,
      timer: number,
      checking = false
    async function check() {
      if (checking) return
      checking = true
      try {
        const s = await api.status()
        if (!active) return
        if (s.unlocked && getToken()) {
          setScreen('vault')
          timer = window.setTimeout(check, Math.min(15000, (s.remaining + 1) * 1000))
        } else {
          setToken(null)
          setScreen(s.initialized ? 'unlock' : 'setup')
        }
      } catch {
        if (active) setScreen('error')
      } finally {
        checking = false
      }
    }
    function visible() {
      if (!document.hidden) {
        window.clearTimeout(timer)
        void check()
      }
    }
    void check()
    document.addEventListener('visibilitychange', visible)
    return () => {
      active = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [screen])
  function lock() {
    const result = api.lock()
    setToken(null)
    setScreen('unlock')
    result.catch(() => toast.error('本页已锁定，服务端会话未确认关闭'))
  }
  function passwordChanged() {
    setToken(null)
    setScreen('unlock')
    toast.success('主密码已修改，请用新密码解锁')
  }
  if (screen === 'vault') return <Workspace lock={lock} passwordChanged={passwordChanged} />
  if (screen === 'setup' || screen === 'unlock')
    return <UnlockScreen initialized={screen === 'unlock'} onUnlocked={() => setScreen('vault')} />
  return (
    <div className="grid h-full place-items-center text-sm text-slate-500">
      {screen === 'error' ? (
        <button onClick={() => setScreen('loading')}>无法连接本地服务，点击重试</button>
      ) : (
        '正在连接本地服务…'
      )}
    </div>
  )
}
export default function App() {
  return (
    <ToastProvider>
      <Main />
    </ToastProvider>
  )
}
