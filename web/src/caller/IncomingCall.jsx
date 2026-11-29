export default function IncomingCall({ call, onAnswer, onDecline, onClose }) {
  const ringing = call.state === 'ringing';
  const status = { ringing: 'is calling you back (simulated)', connecting: 'Connecting…', speaking: 'Agent speaking…', done: 'Call ended' };
  return (
    <div className="incoming" role="dialog" aria-label="Incoming call">
      <div className="dial-art">{ringing ? '📲' : '📞'}</div>
      <b>Sharma Furniture</b>
      <small>{status[call.state]}</small>
      {call.text && <p>{call.text}</p>}
      {ringing ? (
        <div className="actions">
          <button type="button" className="call-btn" onClick={onAnswer}>Answer</button>
          <button type="button" className="end-btn" onClick={onDecline}>Decline</button>
        </div>
      ) : <button type="button" className="end-btn" onClick={onClose}>{call.state === 'done' ? 'Close' : 'Hang up'}</button>}
    </div>
  );
}
