import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

const API_URL = import.meta.env.VITE_API_URL;

export default function BookParcelPage() {
  const { token } = useAuth();
  const [hubs, setHubs] = useState([]);
  const [originHubId, setOriginHubId] = useState('');
  const [destinationCity, setDestinationCity] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [serviceType, setServiceType] = useState('standard');
  const [trackingId, setTrackingId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/hubs`)
      .then((response) => response.json())
      .then((data) => {
        const operational = (data.hubs || []).filter((hub) => hub.isOperational);
        setHubs(operational);
        if (operational.length) setOriginHubId(operational[0]._id);
      })
      .catch(() => setError('Unable to load hubs.'));
  }, []);

  // Derived during render from the other state values (not stored in state).
  const weight = Number(weightKg) || 0;
  const estimate = Math.round((50 + 20 * weight) * (serviceType === 'express' ? 1.5 : 1));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setTrackingId('');
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/parcels`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          originHubId,
          destinationCity,
          weightKg: Number(weightKg),
          serviceType,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Booking failed');
      setTrackingId(data.parcel.trackingId);
      setDestinationCity('');
      setWeightKg('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="panel">
      <h1>Book a parcel</h1>
      <form onSubmit={handleSubmit} className="form">
        <label>Origin hub
          <select value={originHubId} onChange={(e) => setOriginHubId(e.target.value)} required>
            <option value="">Select a hub</option>
            {hubs.map((hub) => (
              <option key={hub._id} value={hub._id}>{hub.name} — {hub.city}</option>
            ))}
          </select>
        </label>
        <label>Destination city
          <input value={destinationCity} onChange={(e) => setDestinationCity(e.target.value)} required />
        </label>
        <label>Weight (kg)
          <input type="number" min="0.1" max="30" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} required />
        </label>
        <label>Service type
          <select value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
            <option value="standard">Standard</option>
            <option value="express">Express</option>
          </select>
        </label>

        <p className="estimate">Estimated charge: ₹{estimate}</p>
        {error && <p className="error">{error}</p>}
        <button className="button" disabled={loading}>{loading ? 'Booking…' : 'Book parcel'}</button>
      </form>

      {trackingId && (
        <div className="success">
          Booked successfully! Tracking ID: <strong>{trackingId}</strong>
        </div>
      )}
    </section>
  );
}
