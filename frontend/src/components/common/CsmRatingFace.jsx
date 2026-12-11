import React from 'react';

/**
 * Monochrome line-art rating face icons matching the official ISAT U QF-HRM-15
 * Client Satisfaction Measurement paper form (levels 5 down to 1).
 */
export const CsmRatingFace = ({ level, size = 24 }) => {
  const mouthByLevel = {
    5: <path d="M8 14.2c1 2.2 2.4 3.3 4 3.3s3-1.1 4-3.3z" fill="none" stroke="#000" strokeWidth="1.5" strokeLinejoin="round" />,
    4: <path d="M8.5 14.6c1 1.6 2.1 2.4 3.5 2.4s2.5-.8 3.5-2.4" fill="none" stroke="#000" strokeWidth="1.5" strokeLinecap="round" />,
    3: <line x1="8.8" y1="15.5" x2="15.2" y2="15.5" stroke="#000" strokeWidth="1.5" strokeLinecap="round" />,
    2: <path d="M8.5 16.6c1-1.5 2.1-2.2 3.5-2.2s2.5.7 3.5 2.2" fill="none" stroke="#000" strokeWidth="1.5" strokeLinecap="round" />,
    1: <path d="M8.2 17.2c1.1-2 2.3-2.9 3.8-2.9s2.7.9 3.8 2.9" fill="none" stroke="#000" strokeWidth="1.5" strokeLinecap="round" />
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ display: 'block', margin: '0 auto 3px auto' }}
    >
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="#000" strokeWidth="1.6" />
      {level === 1 && (
        <>
          <line x1="7.5" y1="8.4" x2="10.4" y2="9.4" stroke="#000" strokeWidth="1.3" strokeLinecap="round" />
          <line x1="16.5" y1="8.4" x2="13.6" y2="9.4" stroke="#000" strokeWidth="1.3" strokeLinecap="round" />
        </>
      )}
      <circle cx="9.2" cy="10.2" r="1.15" fill="#000" />
      <circle cx="14.8" cy="10.2" r="1.15" fill="#000" />
      {mouthByLevel[level] || mouthByLevel[3]}
    </svg>
  );
};
