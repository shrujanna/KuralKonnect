import { Link } from 'react-router-dom';

export default function EntryPage() {
  return (
    <main className="entry-page">
      <header className="entry-brand"><span className="entry-mark">க</span><span>Kural<span>Konnect</span></span></header>
      <section className="entry-hero">
        <span className="entry-kicker">A small-business voice and chat demo</span>
        <h1>One shop. Two simple ways to try it.</h1>
        <p>See how customer conversations become useful work for a shop owner.</p>
      </section>
      <section className="entry-choices" aria-label="Choose a demo">
        <Link className="entry-choice" to="/owner">
          <span className="entry-choice-icon" aria-hidden="true">▤</span>
          <span className="entry-choice-copy"><b>Owner dashboard</b><small>Review customer questions, bookings, inventory and shop details.</small></span>
          <span className="entry-arrow" aria-hidden="true">→</span>
        </Link>
        <Link className="entry-choice" to="/customer">
          <span className="entry-choice-icon" aria-hidden="true">▣</span>
          <span className="entry-choice-copy"><b>Customer demo</b><small>Choose the demo shop, ask a question, or try a simulated call.</small></span>
          <span className="entry-arrow" aria-hidden="true">→</span>
        </Link>
      </section>
      <footer className="entry-foot">Prototype · conversations and calls are simulated</footer>
    </main>
  );
}
