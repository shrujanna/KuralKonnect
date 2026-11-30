import { Link } from 'react-router-dom';

export default function EntryPage() {
  return (
    <main className="entry-page">
      <header className="entry-brand"><span className="entry-mark">க</span><span>Kural<span>Konnect</span></span></header>
      <section className="entry-hero">
        <span className="entry-kicker">A multilingual voice and chat salesperson for furniture shops</span>
        <h1>One shop. Two simple ways to try it.</h1>
        <p>Open the owner dashboard and the customer side in two tabs to watch chats and bookings arrive.</p>
      </section>
      <section className="entry-choices" aria-label="Choose a demo">
        <Link className="entry-choice" to="/owner">
          <span className="entry-choice-icon" aria-hidden="true">▤</span>
          <span className="entry-choice-copy"><b>Owner dashboard</b><small>Add your shop, or open the demo shop: Sharma Furniture / sharma-demo.</small></span>
          <span className="entry-arrow" aria-hidden="true">→</span>
        </Link>
        <Link className="entry-choice" to="/customer">
          <span className="entry-choice-icon" aria-hidden="true">▣</span>
          <span className="entry-choice-copy"><b>Customer demo</b><small>Choose a shop, then chat, call or book.</small></span>
          <span className="entry-arrow" aria-hidden="true">→</span>
        </Link>
      </section>
      <footer className="entry-foot">Prototype · in-app conversations and calls are simulated</footer>
    </main>
  );
}
