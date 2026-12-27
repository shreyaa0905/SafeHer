import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowLeft,
  FiSend,
  FiShield,
  FiAlertCircle,
  FiMapPin,
  FiUsers
} from 'react-icons/fi';

import { sendMessage, findNearestHelp, errorMessage, isWakingError, waitForServer } from '../services/api';
import { detectEmergency } from '../utils/emergencyIntent';
import { getPosition } from '../utils/geolocation';
import SafeMarkdown from '../components/SafeMarkdown';
import Citations from '../components/Citations';

const SUGGESTIONS = [
  {
    icon: FiAlertCircle,
    text: 'What should I do in an emergency?'
  },
  {
    icon: FiMapPin,
    text: 'How can I stay safe while travelling?'
  },
  {
    icon: FiUsers,
    text: 'How does SOS alert my contacts?'
  }
];

// Answered with OpenStreetMap data, not by the AI
const FIND_HELP = [
  { helpType: 'police station', text: 'Find nearby police stations' },
  { helpType: 'hospital', text: 'Find nearby hospitals' }
];

const TROUBLE = "I'm having trouble responding right now. Please try again. In an emergency, call 112.";

const Chatbot = () => {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        "Hello! I'm SafeHer AI, your personal safety assistant. How can I help you stay safe today?"
    }
  ]);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [waking, setWaking] = useState(false);
  // Shown at once, even offline, when a message sounds like someone is in danger
  const [danger, setDanger] = useState(false);

  const bottomRef = useRef(null);

  useEffect(() => {
    if (messages.length === 1) return; // keep the welcome text in view
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth'
    });
  }, [messages, loading]);

  const addMessage = (msg) => setMessages(prev => [...prev, msg]);

  const handleSend = async (suggestionText = null) => {
    const text = suggestionText || input.trim();

    if (!text || loading) return;

    setInput('');

    addMessage({ role: 'user', content: text });
    if (detectEmergency(text).emergency) setDanger(true);

    setLoading(true);

    const ask = async () => {
      try {
        return await sendMessage({ message: text, conversationId });
      } catch (err) {
        // The server forgets conversations after a day: continue in a new one
        if (err.response?.data?.code !== 'CONVERSATION_NOT_FOUND') throw err;
        return sendMessage({ message: text });
      }
    };

    try {
      let res;
      try {
        res = await ask();
      } catch (err) {
        if (!isWakingError(err)) throw err;
        // The free server was asleep: wait for it, then try once more
        setWaking(true);
        await waitForServer();
        res = await ask();
      }
      if (res.data.emergency) setDanger(true);
      addMessage({ role: 'assistant', content: res.data.message, citations: res.data.citations });
      setConversationId(res.data.conversationId);
    } catch (err) {
      addMessage({ role: 'assistant', content: errorMessage(err, TROUBLE) });
    }

    setWaking(false);
    setLoading(false);
  };

  const handleFindHelp = async ({ helpType, text }) => {
    if (loading) return;
    addMessage({ role: 'user', content: text });
    setLoading(true);
    try {
      const coords = await getPosition();
      if (!coords) {
        addMessage({ role: 'assistant', content: 'I need your location for this. Please allow location access and try again. In an emergency, call 112.' });
      } else {
        const { data } = await findNearestHelp({ ...coords, helpType });
        addMessage({ role: 'assistant', content: data.advice, places: data.places, mapSearchUrl: data.mapSearchUrl });
      }
    } catch (err) {
      addMessage({ role: 'assistant', content: errorMessage(err, TROUBLE) });
    }
    setLoading(false);
  };

  const isInitialChat = messages.length === 1;

  return (
    <div style={styles.page}>

      {/* ================= HEADER ================= */}

      <div style={styles.header}>

        <Link
          to="/"
          className="page-header-back"
          style={styles.backButton}
        >
          <FiArrowLeft size={19} />
        </Link>

        <div style={styles.headerInfo}>

          <div style={styles.headerTitleRow}>
            <p style={styles.headerTitle}>
              SafeHer AI
            </p>

            <div style={styles.onlineDot} />
          </div>

          <p style={styles.headerSub}>
            Safety assistant
          </p>

        </div>

      </div>


      {/* ================= CHAT AREA ================= */}

      <div style={styles.chatArea}>

        {isInitialChat ? (

          /* ---------- WELCOME STATE ---------- */

          <div style={styles.welcomeContainer}>

            <div style={styles.welcomeAvatar}>
              <FiShield
                size={27}
                color="white"
              />
            </div>

            <h2 style={styles.welcomeTitle}>
              How can I help you?
            </h2>

            <p style={styles.welcomeText}>
              I'm your SafeHer AI assistant. Ask me
              anything about personal safety, emergencies,
              or using the app.
            </p>


            {/* Suggestions */}

            <div style={styles.suggestions}>

              {FIND_HELP.map((item) => (
                <button key={item.helpType} onClick={() => handleFindHelp(item)} style={styles.suggestionButton}>
                  <div style={styles.suggestionIcon}>
                    <FiMapPin size={16} color="var(--color-accent)" />
                  </div>
                  <span>{item.text}</span>
                </button>
              ))}

              {SUGGESTIONS.map(
                ({ icon: Icon, text }) => (

                  <button
                    key={text}
                    onClick={() => handleSend(text)}
                    style={styles.suggestionButton}
                  >

                    <div style={styles.suggestionIcon}>
                      <Icon
                        size={16}
                        color="var(--color-accent)"
                      />
                    </div>

                    <span>
                      {text}
                    </span>

                  </button>

                )
              )}

            </div>

          </div>

        ) : (

          /* ---------- CHAT MESSAGES ---------- */

          <>
            {messages.map((msg, i) => (

              <div
                key={i}
                style={
                  msg.role === 'user'
                    ? styles.userRow
                    : styles.botRow
                }
              >

                {msg.role === 'assistant' && (
                  <div style={styles.botAvatar}>
                    <FiShield
                      size={15}
                      color="white"
                    />
                  </div>
                )}

                <div style={msg.role === 'user' ? styles.userBubble : styles.botBubble}>
                  {msg.role === 'user' ? msg.content : <SafeMarkdown text={msg.content} />}
                  {msg.role === 'assistant' && <Citations citations={msg.citations} />}
                  {msg.places?.map((place) => (
                    <div key={`${place.latitude},${place.longitude}`} style={styles.place}>
                      <strong>{place.name}</strong> ({place.distanceKm} km)
                      {place.phone && <div>{place.phone}</div>}
                      <a href={place.directionsUrl} target="_blank" rel="noopener noreferrer">Directions</a>
                    </div>
                  ))}
                  {msg.mapSearchUrl && (
                    <div style={styles.place}>
                      <a href={msg.mapSearchUrl} target="_blank" rel="noopener noreferrer">Search on Google Maps</a>
                      {msg.places.length > 0 && <div style={{ opacity: 0.7 }}>Places © OpenStreetMap contributors</div>}
                    </div>
                  )}
                </div>

              </div>

            ))}


            {/* Loading */}

            {loading && (
              <div style={styles.botRow}>

                <div style={styles.botAvatar}>
                  <FiShield
                    size={15}
                    color="white"
                  />
                </div>

                <div style={styles.typingBubble} role="status">

                  {waking && <span style={styles.waking}>Waking up the server…</span>}
                  {[0, 1, 2].map(i => (
                    <div
                      key={i}
                      style={{
                        ...styles.typingDot,
                        animationDelay: `${i * 0.15}s`
                      }}
                    />
                  ))}

                </div>

              </div>
            )}
          </>

        )}

        {danger && (
          <div className="alert alert-error" role="alert" style={styles.danger}>
            <strong>In danger right now?</strong>
            <div style={styles.dangerActions}>
              <a href="tel:112" style={styles.dangerCall}>Call 112</a>
              <Link to="/" style={styles.dangerSos}>Open SOS</Link>
            </div>
          </div>
        )}

        <div ref={bottomRef} />

      </div>


      {/* ================= INPUT ================= */}

      <div style={styles.inputWrapper}>

        <div style={styles.inputRow}>

          <input
            className="input-field"
            type="text"
            placeholder="Ask about safety..."
            value={input}
            maxLength={2000}
            aria-label="Message"
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                handleSend();
              }
            }}
            disabled={loading}
            style={styles.input}
          />

          <button
            onClick={() => handleSend()}
            disabled={loading || !input.trim()}
            style={{
              ...styles.sendBtn,
              opacity:
                loading || !input.trim()
                  ? 0.55
                  : 1
            }}
          >
            <FiSend size={18} />
          </button>

        </div>

      </div>

    </div>
  );
};


const styles = {

  /* ================= PAGE ================= */

  page: {
  maxWidth: 'var(--max-width)',
  margin: '0 auto',
  height: 'calc(100vh - 64px)',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--color-bg)',
  position: 'relative',
},


  /* ================= HEADER ================= */

  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-md)',
    padding: '14px var(--space-md)',
    background: 'var(--color-white)',
    borderBottom: '1px solid var(--color-gray-light)',
    flexShrink: 0
  },

  backButton: {
    flexShrink: 0
  },

  headerInfo: {
    flex: 1
  },

  headerTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px'
  },

  headerTitle: {
    margin: 0,
    fontWeight: '700',
    fontSize: 'var(--font-md)',
    color: 'var(--color-primary)'
  },

  headerSub: {
    margin: '2px 0 0',
    fontSize: 'var(--font-xs)',
    color: 'var(--color-gray)'
  },

  onlineDot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    background: 'var(--color-success)'
  },


  /* ================= CHAT AREA ================= */

  chatArea: {
    flex: 1,
    padding: '28px var(--space-md) 20px',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-sm)'
  },


  /* ================= WELCOME ================= */

  welcomeContainer: {
    width: '100%',
    maxWidth: '440px',
    margin: '18px auto 0',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center'
  },

  welcomeAvatar: {
    width: '62px',
    height: '62px',
    borderRadius: '50%',
    background: 'var(--color-accent)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 6px 20px rgba(233,69,96,0.25)',
    marginBottom: '16px'
  },

  welcomeTitle: {
    margin: 0,
    fontSize: '20px',
    fontWeight: '700',
    color: 'var(--color-primary)'
  },

  welcomeText: {
    margin: '8px 0 22px',
    maxWidth: '330px',
    fontSize: '13px',
    lineHeight: '1.6',
    color: 'var(--color-gray)'
  },


  /* ================= SUGGESTIONS ================= */

  suggestions: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '9px'
  },

  suggestionButton: {
    width: '100%',
    padding: '12px 13px',
    borderRadius: '12px',
    border: '1px solid var(--color-gray-light)',
    background: 'var(--color-white)',
    color: 'var(--color-primary)',
    display: 'flex',
    alignItems: 'center',
    gap: '11px',
    textAlign: 'left',
    cursor: 'pointer',
    fontSize: '12px',
    lineHeight: '1.4',
    boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
  },

  suggestionIcon: {
    width: '32px',
    height: '32px',
    minWidth: '32px',
    borderRadius: '9px',
    background: '#FFF0F3',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },


  /* ================= CHAT MESSAGES ================= */

  userRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: '4px'
  },

  botRow: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '9px',
    marginTop: '4px'
  },

  botAvatar: {
    width: '30px',
    height: '30px',
    borderRadius: '50%',
    background: 'var(--color-accent)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },

  userBubble: {
    background: 'var(--color-primary)',
    color: 'white',
    padding: '11px 15px',
    borderRadius: '18px 18px 4px 18px',
    maxWidth: '75%',
    fontSize: 'var(--font-sm)',
    lineHeight: '1.5'
  },

  botBubble: {
    background: 'var(--color-white)',
    color: 'var(--color-primary)',
    padding: '11px 15px',
    borderRadius: '18px 18px 18px 4px',
    maxWidth: '75%',
    fontSize: 'var(--font-sm)',
    lineHeight: '1.5',
    border: '1px solid var(--color-gray-light)'
  },

  place: {
    marginTop: '8px',
    paddingTop: '8px',
    borderTop: '1px solid var(--color-gray-light)'
  },

  waking: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginRight: '8px'
  },
  danger: {
    marginTop: '12px'
  },
  dangerActions: {
    display: 'flex',
    gap: '10px',
    marginTop: '8px'
  },
  dangerCall: {
    fontWeight: '700',
    color: 'white',
    background: 'var(--color-accent)',
    padding: '8px 14px',
    borderRadius: 'var(--radius-sm)',
    textDecoration: 'none'
  },
  dangerSos: {
    fontWeight: '700',
    color: 'var(--color-accent)',
    border: '1px solid var(--color-accent)',
    padding: '8px 14px',
    borderRadius: 'var(--radius-sm)',
    textDecoration: 'none'
  },
  typingBubble: {
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-light)',
    borderRadius: '18px 18px 18px 4px',
    padding: '14px 16px',
    display: 'flex',
    gap: '4px'
  },

  typingDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: 'var(--color-gray)',
    animation: 'pulse 1s infinite'
  },


  /* ================= INPUT ================= */

 inputWrapper: {
  padding: '10px 14px 16px',
  background: 'var(--color-bg)',
  flexShrink: 0,
  marginBottom: '64px'
},

  inputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '9px',
    padding: '6px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-light)',
    borderRadius: 'var(--radius-full)',
    boxShadow: '0 3px 14px rgba(0,0,0,0.06)'
  },

  input: {
    margin: 0,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    flex: 1,
    borderRadius: 'var(--radius-full)',
    padding: '8px 10px',
    fontSize: '13px'
  },

  sendBtn: {
    width: '42px',
    height: '42px',
    borderRadius: '50%',
    background: 'var(--color-accent)',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    padding: 0,
    border: 'none',
    cursor: 'pointer'
  }

};

export default Chatbot;
