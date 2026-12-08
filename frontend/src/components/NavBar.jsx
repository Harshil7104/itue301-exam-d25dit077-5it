import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function NavBar() {
  const { token, role, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <nav className="nav">
      <div className="nav-inner">
        <Link className="brand" to="/">
          SwiftParcel
        </Link>
        <div className="nav-links">
          {token && <Link to="/book">Book</Link>}
          {token && <Link to="/my-parcels">My Parcels</Link>}
          {token && role === 'agent' && <Link to="/agent">Agent</Link>}
          {token && (
            <button className="link-button" onClick={handleLogout}>
              Logout
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}
