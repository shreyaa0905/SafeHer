import React from 'react';

// Turns the small part of Markdown the assistant uses into React elements. Text is
// always passed as text, so HTML in an answer is displayed and never executed.
const inline = (text) => text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) => {
  if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
  if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <em key={i}>{part.slice(1, -1)}</em>;
  return part;
});

const SafeMarkdown = ({ text }) => String(text ?? '').split('\n').map((line, i) => {
  if (!line.trim()) return <div key={i} style={{ height: '8px' }} />;
  const heading = line.match(/^\s*#{1,6}\s*(.+)$/);
  if (heading) return <div key={i}><strong>{inline(heading[1])}</strong></div>;
  const bullet = line.match(/^\s*[-*•]\s+(.+)$/);
  if (bullet) return <div key={i} style={{ paddingLeft: '12px' }}>• {inline(bullet[1])}</div>;
  return <div key={i}>{inline(line)}</div>;
});

export default SafeMarkdown;
