import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiUser, FiPhone, FiTrash2, FiPlus, FiUsers } from 'react-icons/fi';
import { useSos } from '../context/SosContext';
import { getContacts, addContact, deleteContact, errorMessage } from '../services/api';

const Contacts = () => {
  const { setContactCount } = useSos();
  const [contacts, setContacts] = useState([]);
  const [formData, setFormData] = useState({ name: '', phone: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const fetchContacts = useCallback(async () => {
    try {
      const res = await getContacts();
      setContacts(res.data.contacts);
      setContactCount(res.data.contacts.length);
    } catch (err) { setError(errorMessage(err, 'Failed to load contacts')); }
    setLoading(false);
  }, [setContactCount]);

  useEffect(() => { fetchContacts(); }, [fetchContacts]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await addContact(formData);
      setMessage('Contact added successfully');
      setFormData({ name: '', phone: '' });
      fetchContacts();
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      setError(errorMessage(err, 'Failed to add contact'));
    }
    setBusy(false);
  };

  const handleDelete = async ({ _id: id, name }) => {
    // One wrong tap must not silently remove someone from emergency alerts
    if (!window.confirm(`Remove ${name}? They will no longer get your emergency alerts.`)) return;
    setError('');
    try {
      await deleteContact(id);
      fetchContacts();
    } catch (err) { setError(errorMessage(err, 'Failed to delete')); }
  };

  return (
    <div className="page" style={{ paddingBottom: '90px' }}>

      {/* Header */}
      <div className="page-header">
        <Link to="/" className="page-header-back">
          <FiArrowLeft size={18} />
        </Link>
        <div className="page-header-info">
          <h1>Trusted Contacts</h1>
          <p>Alerted during emergencies</p>
        </div>
      </div>

      {/* Add form */}
      <div className="card">
        <p className="card-title">Add a contact</p>
        {message && <div className="alert alert-success">{message}</div>}
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <form onSubmit={handleAdd}>
          <div className="input-group">
            <label className="input-label" htmlFor="contact-name">Name</label>
            <div className="input-with-icon">
              <FiUser size={15} className="input-icon" />
              <input
                className="input-field"
                id="contact-name"
                type="text"
                placeholder="Contact name"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="input-group">
            <label className="input-label" htmlFor="contact-phone">Phone number</label>
            <div className="input-with-icon">
              <FiPhone size={15} className="input-icon" />
              <input
                className="input-field"
                id="contact-phone"
                type="tel"
                placeholder="+91 98765 43210"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                required
              />
            </div>
          </div>
          <button type="submit" className="btn-primary" disabled={busy}>
            <FiPlus size={16} />
            Add Contact
          </button>
        </form>
      </div>

      {/* List */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 'var(--space-sm)' }}>
        <p className="section-label" style={{ margin: 0 }}>Your Contacts</p>
        <span style={styles.badge}>{contacts.length}</span>
      </div>

      {loading ? (
        <p className="text-gray text-sm">Loading…</p>
      ) : contacts.length === 0 ? (
        <div className="empty-state">
          <FiUsers size={40} />
          <p>No contacts yet</p>
          <span>Add someone you trust above</span>
        </div>
      ) : (
        contacts.map(contact => (
          <div key={contact._id} style={styles.contactRow}>
            <div className="avatar">
              {contact.name.charAt(0).toUpperCase()}
            </div>
            <div style={styles.contactInfo}>
              <p style={styles.contactName}>{contact.name}</p>
              <p style={styles.contactPhone}>{contact.phone}</p>
            </div>
            <button
              onClick={() => handleDelete(contact)}
              style={styles.deleteBtn}
              title="Remove contact"
              aria-label={`Remove ${contact.name}`}
            >
              <FiTrash2 size={16} />
            </button>
          </div>
        ))
      )}
    </div>
  );
};

const styles = {
  badge: {
    background: '#FFF0F3',
    color: 'var(--color-accent)',
    fontSize: 'var(--font-xs)',
    fontWeight: '700',
    padding: '2px 8px',
    borderRadius: 'var(--radius-full)'
  },
  contactRow: {
    background: 'var(--color-white)',
    borderRadius: 'var(--radius-md)',
    padding: 'var(--space-md)',
    marginBottom: 'var(--space-sm)',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-md)',
    border: '1px solid var(--color-gray-light)'
  },
  contactInfo: { flex: 1 },
  contactName: {
    fontWeight: '600',
    fontSize: 'var(--font-md)',
    color: 'var(--color-primary)'
  },
  contactPhone: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginTop: '2px'
  },
  deleteBtn: {
    background: 'transparent',
    color: 'var(--color-gray)',
    padding: '8px',
    borderRadius: 'var(--radius-sm)',
    width: 'auto',
    border: '1px solid var(--color-gray-light)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }
};

export default Contacts;
