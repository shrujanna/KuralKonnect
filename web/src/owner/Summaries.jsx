import { badge } from '../lib/langs.js';
import { MessageStatus, Transcript, time } from './shared.jsx';

const dur = (c) => (c.endedAt ? `${Math.max(1, Math.round((c.endedAt - c.startedAt) / 1000))}s` : 'live');

export default function Summaries({ calls, messages, ownerLang, flash, t = (s) => s }) {
  return (
    <section className="panel">
      <h3>{t('Call summaries')}<span className="count">{calls.length}</span></h3>
      {!calls.length && <p className="muted">{t('No calls yet. Open the Caller screen and call the shop.')}</p>}
      <ul className="list">
        {calls.map((c) => {
          const details = messages.find((m) => m.id === c.detailsMessageId);
          return (
            <li key={c.id} className={flash[c.id] ? 'flash' : ''}>
              <div className="li-top">
                <b>{time(c.startedAt)}</b>
                <span className={`chip ${c.status === 'active' ? 'ok' : c.status === 'dropped' ? 'bad' : c.status === 'handoff' ? 'warn' : ''}`}>{t(c.status)}</span>
                <small>{badge([c.mainLang])} · {dur(c)}{c.noise ? ' · noisy' : ''}</small>
                {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
              </div>
              <p>{c.summaries?.[ownerLang] || c.oneLine || t(c.status === 'active' ? 'Call in progress…' : 'Writing summary…')}</p>
              {details && (
                <details><summary>{t('Details sent to customer')} <MessageStatus m={details} /></summary><pre className="wa-text">{details.text}</pre></details>
              )}
              <details><summary>{t('Transcript')}</summary><Transcript call={c} /></details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
