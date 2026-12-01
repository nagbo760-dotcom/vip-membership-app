
import { useEffect, useRef, useState } from 'react'
import { Crown, Download } from 'lucide-react'

type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export default function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [visible, setVisible] = useState(false)
  const pendingInvite = useRef(false)

  useEffect(() => {
    const installed = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as any).standalone === true

    if (installed()) return

    pendingInvite.current = sessionStorage.getItem('vip-install-invite') === '1'

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      const install = event as InstallEvent
      setInstallEvent(install)

      if (pendingInvite.current) {
        setVisible(true)
      }
    }

    const handleInvite = () => {
      if (installed()) return

      pendingInvite.current = true
      sessionStorage.setItem('vip-install-invite', '1')

      if (installEvent) {
        setVisible(true)
      }
    }

    const handleInstalled = () => {
      setVisible(false)
      pendingInvite.current = false
      sessionStorage.removeItem('vip-install-invite')
      setInstallEvent(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('vip-install-invite', handleInvite)
    window.addEventListener('appinstalled', handleInstalled)

    if (pendingInvite.current && installEvent) {
      setVisible(true)
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('vip-install-invite', handleInvite)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [installEvent])

  async function installApp() {
    if (!installEvent) return

    try {
      await installEvent.prompt()
      await installEvent.userChoice

      setVisible(false)
      pendingInvite.current = false
      sessionStorage.removeItem('vip-install-invite')
      setInstallEvent(null)
    } catch (error) {
      console.error('Installation failed:', error)
    }
  }

  if (!visible || !installEvent) return null

  return (
    <div className="install-overlay">
      <section className="install-card">
        <div className="install-icon">
          <Crown size={38} />
        </div>

        <h2>Install VIP Membership</h2>

        <p>
          Install our official app on your phone for quick and easy access
          to your membership account, private messages and announcements.
        </p>

        <button className="gold-btn install-button" onClick={installApp}>
          <Download size={19} />
          INSTALL NOW
        </button>
      </section>
    </div>
  )
}
