const STATUS_COLORS = {
  booked: '#2563eb',
  'in-transit': '#ea580c',
  'out-for-delivery': '#7c3aed',
  delivered: '#16a34a',
  cancelled: '#6b7280',
};

export default function ParcelCard({
  trackingId,
  destinationCity,
  weightKg,
  serviceType,
  status,
  charge,
  onCancel,
}) {
  return (
    <article className="card">
      <div className="card-top">
        <span className="tracking">{trackingId}</span>
        <span
          className="pill"
          style={{ background: STATUS_COLORS[status] || '#6b7280' }}
        >
          {status}
        </span>
      </div>

      <div className="card-body">
        <p><strong>To:</strong> {destinationCity}</p>
        <p><strong>Weight:</strong> {weightKg} kg</p>
        <p>
          <strong>Service:</strong> {serviceType}
          {serviceType === 'express' && <span className="tag">EXPRESS</span>}
        </p>
        <p><strong>Charge:</strong> ₹{charge}</p>
      </div>

      {status === 'booked' && (
        <button className="button danger small" onClick={() => onCancel(trackingId)}>
          Cancel
        </button>
      )}
    </article>
  );
}
