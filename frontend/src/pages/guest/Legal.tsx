export default function Legal({ kind }: { kind: 'privacy' | 'terms' }) {
  const isPrivacy = kind === 'privacy'
  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <header>
        <h1 className="text-3xl font-extrabold text-maxi-900">
          {isPrivacy ? 'Privacy policy' : 'Terms of use'}
        </h1>
        <p className="mt-1 text-sm text-ink/50">Version 1.0 · 14 December 2026</p>
      </header>

      {isPrivacy ? (
        <div className="card space-y-4 text-sm leading-relaxed text-ink/80">
          <section>
            <h2 className="mb-1 font-extrabold text-maxi-800">Notice under the DPDP Act 2023</h2>
            <p>
              Maxi processes your personal data only for the purposes you consent to, item by item.
              Core processing is required to hold an account; every other purpose (AI chat, voice
              analysis, push notifications, mood insights, counsellor sharing, pilot research) is
              optional and off by default.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-extrabold text-maxi-800">What we store and for how long</h2>
            <p>
              Your content is encrypted with a key unique to you. Chat messages follow your chosen
              retention (7, 30 or 90 days). Voice labels are kept 90 days, completed to-dos 30 days,
              and crisis-gate timestamps and audit logs 12 months. Deletion of your account destroys
              your data key and all of your content, irreversibly.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-extrabold text-maxi-800">Your rights</h2>
            <p>
              You can view what Maxi learned about you, export all of your data as a file, correct
              your profile, withdraw any consent with immediate effect, and delete everything at any
              time — all from the Privacy centre.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-extrabold text-maxi-800">Grievance officer</h2>
            <p>
              grievance@maxi.app — we acknowledge complaints and aim to respond within 30 days.
            </p>
          </section>
        </div>
      ) : (
        <div className="card space-y-4 text-sm leading-relaxed text-ink/80">
          <section>
            <h2 className="mb-1 font-extrabold text-maxi-800">What Maxi is</h2>
            <p>
              Maxi is an AI wellness companion for adults (18+). It is not a doctor, therapist or
              emergency service, it never diagnoses, never comments on medication, and is not
              clinically validated. In a crisis contact Tele-MANAS 14416 or 112.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-extrabold text-maxi-800">Acceptable use</h2>
            <p>
              Use Maxi only for your own wellbeing. Do not attempt to access other people’s data,
              probe the safety systems, or use the service to harm yourself or others.
            </p>
          </section>
          <section>
            <h2 className="mb-1 font-extrabold text-maxi-800">Accounts</h2>
            <p>
              You are responsible for keeping your password safe. We may suspend accounts for abuse
              or security reasons; suspension notices never include your content.
            </p>
          </section>
        </div>
      )}

      <div className="flex gap-3">
        <button onClick={() => window.print()} className="btn-secondary">
          Print
        </button>
        <button onClick={() => history.back()} className="btn-ghost">
          Back
        </button>
      </div>
    </article>
  )
}
