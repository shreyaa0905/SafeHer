import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowLeft,
  FiMapPin,
  FiAlertTriangle,
  FiThumbsUp,
  FiX,
  FiPlus
} from 'react-icons/fi';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  useMapEvents,
  useMap
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getAllReports, createReport, upvoteReport } from '../services/api';

delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png'
});

const CATEGORY_COLORS = {
  harassment: '#E94560',
  'poor lighting': '#D97706',
  'isolated area': '#7C3AED',
  theft: '#DB2777',
  other: '#6B7280'
};

const CATEGORIES = Object.keys(CATEGORY_COLORS);

const createDotIcon = (category) =>
  L.divIcon({
    className: '',
    html: `<div style="width:14px;height:14px;background:${
      CATEGORY_COLORS[category] || '#6B7280'
    };border:2.5px solid white;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,0.25)"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7]
  });

const MapClickHandler = ({ onSelect }) => {
  useMapEvents({
    click: (e) => onSelect(e.latlng)
  });

  return null;
};

// This moves the existing Leaflet map whenever userLoc changes.
const MapRecenter = ({ position }) => {
  const map = useMap();

  useEffect(() => {
    map.setView(position, 15);
  }, [map, position]);

  return null;
};

const DangerMap = () => {
  const [reports, setReports] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [selectedLoc, setSelectedLoc] = useState(null);

  // Initial fallback while the browser gets the real location.
  const [userLoc, setUserLoc] = useState([20.5937, 78.9629]);

  const [formData, setFormData] = useState({
    category: 'harassment',
    description: '',
    address: ''
  });

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    fetchReports();

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLoc([pos.coords.latitude, pos.coords.longitude]);
      },
      (locationError) => {
        console.error('Could not get location:', locationError);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      }
    );
  }, []);

  const fetchReports = async () => {
    try {
      const res = await getAllReports();
      setReports(res.data.reports);
    } catch (err) {
      console.error('Could not fetch reports:', err);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedLoc) {
      setError('Tap on the map to select a location');
      return;
    }

    setError('');

    try {
      await createReport({
        ...formData,
        latitude: selectedLoc.lat,
        longitude: selectedLoc.lng
      });

      setMessage('Report submitted!');
      setShowForm(false);
      setSelectedLoc(null);
      setFormData({
        category: 'harassment',
        description: '',
        address: ''
      });

      fetchReports();

      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit');
    }
  };

  const handleUpvote = async (id) => {
    try {
      await upvoteReport(id);
      fetchReports();
    } catch (err) {
      console.error('Could not upvote report:', err);
    }
  };

  const filtered =
    filter === 'all'
      ? reports
      : reports.filter((report) => report.category === filter);

  return (
    <div className="page">
      <div className="page-header">
        <Link to="/" className="page-header-back">
          <FiArrowLeft size={18} />
        </Link>

        <div className="page-header-info">
          <h1>Danger Map</h1>
          <p>Community reported unsafe areas</p>
        </div>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div style={styles.mapBox}>
        <MapContainer
          center={userLoc}
          zoom={13}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap"
          />

          <MapRecenter position={userLoc} />

          <MapClickHandler
            onSelect={(loc) => showForm && setSelectedLoc(loc)}
          />

          {selectedLoc && (
            <Marker position={selectedLoc}>
              <Popup>Selected location</Popup>
            </Marker>
          )}

          {filtered.map((report) => (
            <Marker
              key={report._id}
              position={[
                report.location.latitude,
                report.location.longitude
              ]}
              icon={createDotIcon(report.category)}
            >
              <Popup>
                <div style={{ minWidth: '160px' }}>
                  <p
                    style={{
                      fontWeight: '700',
                      textTransform: 'capitalize',
                      marginBottom: '4px',
                      color: CATEGORY_COLORS[report.category]
                    }}
                  >
                    {report.category}
                  </p>

                  <p
                    style={{
                      fontSize: '13px',
                      marginBottom: '6px',
                      color: '#374151'
                    }}
                  >
                    {report.description}
                  </p>

                  {report.location.address && (
                    <p
                      style={{
                        fontSize: '11px',
                        color: '#9CA3AF',
                        marginBottom: '8px'
                      }}
                    >
                      {report.location.address}
                    </p>
                  )}

                  <button
                    onClick={() => handleUpvote(report._id)}
                    style={styles.upvoteBtn}
                  >
                    <FiThumbsUp size={11} /> {report.upvotes} agree
                  </button>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      <div style={styles.filterRow}>
        <button
          onClick={() => setFilter('all')}
          style={{
            ...styles.chip,
            ...(filter === 'all' ? styles.chipActive : {})
          }}
        >
          All
        </button>

        {CATEGORIES.map((category) => (
          <button
            key={category}
            onClick={() => setFilter(category)}
            style={{
              ...styles.chip,
              ...(filter === category
                ? {
                    background: CATEGORY_COLORS[category],
                    color: 'white',
                    borderColor: CATEGORY_COLORS[category]
                  }
                : {})
            }}
          >
            {category}
          </button>
        ))}
      </div>

      {!showForm ? (
        <button
          className="btn-primary"
          onClick={() => setShowForm(true)}
          style={{ marginBottom: 'var(--space-md)' }}
        >
          <FiPlus size={16} />
          Report Unsafe Area
        </button>
      ) : (
        <div className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-sm)'
            }}
          >
            <p className="card-title" style={{ margin: 0 }}>
              Report an area
            </p>

            <button
              onClick={() => {
                setShowForm(false);
                setSelectedLoc(null);
              }}
              style={{
                background: 'transparent',
                padding: '4px',
                width: 'auto',
                color: 'var(--color-gray)'
              }}
            >
              <FiX size={18} />
            </button>
          </div>

          <div style={styles.locHint}>
            <FiMapPin
              size={14}
              color={
                selectedLoc
                  ? 'var(--color-success)'
                  : 'var(--color-accent)'
              }
            />

            <p
              style={{
                fontSize: 'var(--font-sm)',
                color: selectedLoc
                  ? 'var(--color-success)'
                  : 'var(--color-accent)'
              }}
            >
              {selectedLoc
                ? `Location selected (${selectedLoc.lat.toFixed(
                    4
                  )}, ${selectedLoc.lng.toFixed(4)})`
                : 'Tap on the map to pin the location'}
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label className="input-label">Category</label>

              <select
                className="input-field"
                value={formData.category}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    category: e.target.value
                  })
                }
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label className="input-label">Description</label>

              <input
                className="input-field"
                type="text"
                placeholder="What happened here?"
                value={formData.description}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    description: e.target.value
                  })
                }
                required
              />
            </div>

            <div className="input-group">
              <label className="input-label">Address (optional)</label>

              <input
                className="input-field"
                type="text"
                placeholder="e.g. Near City Mall, MG Road"
                value={formData.address}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    address: e.target.value
                  })
                }
              />
            </div>

            <button type="submit" className="btn-primary">
              <FiAlertTriangle size={15} />
              Submit Report
            </button>
          </form>
        </div>
      )}

      <div style={styles.statsRow}>
        {[
          { label: 'Total reports', val: reports.length },
          { label: 'Showing', val: filtered.length },
          {
            label: 'Upvotes',
            val: reports.reduce((sum, report) => sum + report.upvotes, 0)
          }
        ].map((stat) => (
          <div
            key={stat.label}
            className="card"
            style={{
              textAlign: 'center',
              padding: 'var(--space-md)',
              marginBottom: 0
            }}
          >
            <p
              style={{
                fontSize: '22px',
                fontWeight: '800',
                color: 'var(--color-accent)'
              }}
            >
              {stat.val}
            </p>

            <p
              style={{
                fontSize: 'var(--font-xs)',
                color: 'var(--color-gray)',
                marginTop: '2px'
              }}
            >
              {stat.label}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

const styles = {
  mapBox: {
    height: '280px',
    borderRadius: 'var(--radius-lg)',
    overflow: 'hidden',
    border: '1px solid var(--color-gray-light)',
    marginBottom: 'var(--space-md)',
    boxShadow: 'var(--shadow-sm)'
  },
  filterRow: {
    display: 'flex',
    gap: '6px',
    overflowX: 'auto',
    paddingBottom: '4px',
    marginBottom: 'var(--space-md)'
  },
  chip: {
    padding: '6px 12px',
    borderRadius: 'var(--radius-full)',
    fontSize: 'var(--font-xs)',
    fontWeight: '600',
    border: '1px solid var(--color-gray-light)',
    background: 'var(--color-white)',
    color: 'var(--color-gray)',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    width: 'auto',
    transition: 'all 0.15s'
  },
  chipActive: {
    background: 'var(--color-accent)',
    color: 'white',
    borderColor: 'var(--color-accent)'
  },
  locHint: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-sm)',
    padding: 'var(--space-sm) var(--space-md)',
    background: 'var(--color-gray-lighter)',
    borderRadius: 'var(--radius-sm)',
    marginBottom: 'var(--space-md)'
  },
  upvoteBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    background: '#FFF0F3',
    color: 'var(--color-accent)',
    border: 'none',
    padding: '4px 10px',
    borderRadius: 'var(--radius-sm)',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    width: 'auto'
  },
  statsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 'var(--space-sm)',
    marginTop: 'var(--space-sm)'
  }
};

export default DangerMap;