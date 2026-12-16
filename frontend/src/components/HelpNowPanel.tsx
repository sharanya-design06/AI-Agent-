import Modal from './Modal'
import { useApp } from '../store'
import { Link } from 'react-router-dom'

export default function HelpNowPanel() {
  const { helpOpen, set, trustedContact, role } = useApp()
  if (!helpOpen) return null
  const close = () => set('helpOpen', false)

  return (
    <Modal title="Help now" onClose={close}>
      <p className="mb-4 text-sm text-ink/70">
        You are not alone. These options work right away — nothing is sent through Maxi.
      </p>
      <div className="space-y-3">
        <a href="tel:14416" className="btn-danger w-full !justify-between">
          Call Tele-MANAS <span className="text-lg">14416</span>
        </a>
        <a href="tel:112" className="btn-danger w-full !justify-between">
          Call emergency services <span className="text-lg">112</span>
        </a>
        {role === 'user' &&
          (trustedContact ? (
            <div className="grid grid-cols-2 gap-3">
              <a href={`tel:${trustedContact.phone}`} className="btn-secondary">
                Call {trustedContact.name}
              </a>
              <a href={`sms:${trustedContact.phone}`} className="btn-secondary">
                Message {trustedContact.name}
              </a>
            </div>
          ) : (
            <p className="rounded-2xl bg-maxi-50 p-3 text-sm">
              No trusted contact saved yet.{' '}
              <Link to="/settings" onClick={close} className="link">
                Add one in Settings
              </Link>
            </p>
          ))}
        <Link
          to={role === 'user' ? '/coping/grounding' : '/help'}
          onClick={close}
          className="btn-calm w-full"
        >
          Start 5-4-3-2-1 grounding
        </Link>
      </div>
      <button onClick={close} className="btn-ghost mt-4 w-full">
        Close
      </button>
    </Modal>
  )
}
