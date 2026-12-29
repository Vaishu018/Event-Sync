// Shared brand gradient combinations (fidelitusgcc.com palette), so the same
// visual meaning stays consistent across the dashboard, the table, and the
// highlight lists. Each also carries a matching glow color for the icon-badge
// drop shadow.
export const GRADIENTS = {
  total: {
    css: 'linear-gradient(135deg, #1e50dc, #2563eb)',
    glow: 'rgba(30, 80, 220, 0.5)',
  },
  today: {
    css: '#ff8c42',
    glow: 'rgba(255, 140, 66, 0.5)',
  },
  upcoming: {
    css: 'linear-gradient(135deg, #2563eb, #38a8f5)',
    glow: 'rgba(37, 99, 235, 0.5)',
  },
  recent: {
    css: 'linear-gradient(135deg, #6366f1, #1e50dc)',
    glow: 'rgba(99, 102, 241, 0.5)',
  },
  events: {
    css: 'linear-gradient(135deg, #38a8f5, #087da7)',
    glow: 'rgba(56, 168, 245, 0.5)',
  },
  todayEvents: {
    css: 'linear-gradient(135deg, #f59e0b, #ff8c42)',
    glow: 'rgba(245, 158, 11, 0.5)',
  },
  notifications: {
    css: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
    glow: 'rgba(139, 92, 246, 0.5)',
  },
  series: {
    css: 'linear-gradient(135deg, #087da7, #1e50dc)',
    glow: 'rgba(8, 125, 167, 0.5)',
  },
};

// Cyclable palette for charts (department breakdown, etc.) — brand colors only.
export const CHART_PALETTE = ['#1e50dc', '#38a8f5', '#087da7', '#6366f1', '#2563eb', '#3a6090'];
