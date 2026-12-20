import React, { useState, useEffect, useCallback } from 'react';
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
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { getAllReports, createReport, upvoteReport, errorMessage } from '../services/api';
import { getPosition } from '../utils/geolocation';

delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow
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
    // wrap: a map scrolled around the world gives longitudes beyond 180
    click: (e) => onSelect(e.latlng.wrap())
  });

  return null;
};

// Shown until the real location is known: the whole country, not a random village.
const INDIA = [20.5937, 78.9629];

// This moves the existing Leaflet map whenever userLoc changes.
const MapRecenter = ({ position }) => {
  const map = useMap();

  useEffect(() => {
    if (position) map.setView(position, 15);
  }, [map, position]);

  return null;
};

const DangerMap = () => {
  const [reports, setReports] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [selectedLoc, setSelectedLoc] = useState(null);

  // null until the browser gives the real location.
  const [userLoc, setUserLoc] = useState(null);

  const [formData, setFormData] = useState({
    category: 'harassment',
    description: '',
    address: ''
  });

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [paging, setPaging] = useState({ page: 0, total: 0, hasMore: false });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchReports = useCallback(async (page = 1) => {
    try {
      const res = await getAllReports(page);
      setPaging(res.data.pagination);
      setReports((prev) => {
        if (page === 1) return res.data.reports;
        const known = new Set(prev.map((r) => r._id));
        return [...prev, ...res.data.reports.filter((r) => !known.has(r._id))];
      });
    } catch (err) {
      setError(errorMessage(err, 'Could not load reports'));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchReports();
    getPosition().then((pos) => {
      if (mounted && pos) setUserLoc([pos.latitude, pos.longitude]);
    });
    return () => { mounted = false; };
  }, [fetchReports]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedLoc) {
      setError('Tap on the map to select a location');
      return;
    }

    if (busy) return;
    setError('');
    setBusy(true);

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
      setError(errorMessage(err, 'Failed to submit'));
    }
    setBusy(false);
  };

  const handleUpvote = async (id) => {
    setError('');
    const mark = (changes) => setReports((prev) => prev.map((r) => (r._id === id ? { ...r, ...changes } : r)));
    try {
      const res = await upvoteReport(id);
      mark({ upvotes: res.data.upvotes, hasUpvoted: true });
    } catch (err) {
      if (err.response?.data?.code === 'ALREADY_UPVOTED') mark({ hasUpvoted: true });
      setError(errorMessage(err, 'Could not upvote this report'));
    }
  };

  const filtered =
    filter === 'all'
      ? reports
      : reports.filter((report) => report.category === filter);

  return (
    <div className="page" style={{ paddingBottom: '90px' }}>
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
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {loading && <p className="text-gray text-sm" role="status">Loading reports…</p>}

      <div style={styles.mapBox}>
        <MapContainer
          center={INDIA}
          zoom={4}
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
                    disabled={report.hasUpvoted}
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
                maxLength={500}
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
                maxLength={200}
                value={formData.address}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    address: e.target.value
                  })
                }
              />
            </div>

            <button type="submit" className="btn-primary" disabled={busy}>
              <FiAlertTriangle size={15} />
              Submit Report
            </button>
          </form>
        </div>
      )}

      {paging.hasMore && (
        <button className="btn-ghost" onClick={() => fetchReports(paging.page + 1)} style={{ marginBottom: 'var(--space-md)' }}>
          Load older reports
        </button>
      )}

      <div style={styles.statsRow}>
        {[
          { label: 'Total reports', val: Math.max(paging.total, reports.length) },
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
