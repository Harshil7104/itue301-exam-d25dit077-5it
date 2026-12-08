import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ParcelCard from '../components/ParcelCard';
import { useAuth } from '../context/AuthContext';

const API_URL = import.meta.env.VITE_API_URL;
const STATUSES = ['All', 'booked', 'in-transit', 'out-for-delivery', 'delivered', 'cancelled'];

export default function MyParcelsPage() {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [parcels, setParcels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch(`${API_URL}/parcels/my`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401) {
          logout();
          navigate('/');
          return;
        }
        if (!response.ok) throw new Error('Request failed');

        const data = await response.json();
        setParcels(data.parcels || []);
      } catch {
        setError('Unable to load your parcels. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [token, logout, navigate]);

  const handleCancel = async (trackingId) => {
    const target = parcels.find((parcel) => parcel.trackingId === trackingId);
    if (!target) return;

    try {
      const response = await fetch(`${API_URL}/parcels/${target._id}/cancel`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) throw new Error('Cancel failed');
      const data = await response.json();
      setParcels((current) =>
        current.map((parcel) => (parcel._id === target._id ? data.parcel : parcel))
      );
    } catch {
      setError('Unable to cancel the parcel. Please try again.');
    }
  };

  // Filter happens in memory over the already-fetched array: no new API request.
  const visibleParcels =
    filter === 'All' ? parcels : parcels.filter((parcel) => parcel.status === filter);

  if (loading) return <section className="panel"><p className="muted">Loading your parcels…</p></section>;
  if (error) return <section className="panel"><p className="error">{error}</p></section>;

  return (
    <section className="panel">
      <div className="row">
        <h1>My parcels</h1>
        <label className="filter">
          Status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
      </div>

      {visibleParcels.length === 0 ? (
        <p className="muted">No parcels to show.</p>
      ) : (
        <div className="grid">
          {visibleParcels.map((parcel) => (
            <ParcelCard key={parcel._id} {...parcel} onCancel={handleCancel} />
          ))}
        </div>
      )}
    </section>
  );
}
