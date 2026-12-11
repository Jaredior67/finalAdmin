import React from 'react';

export const PageTransition = ({ children, className = '' }) => {
  return (
    <div className={`page-transition-wrap ${className}`.trim()}>
      {children}
    </div>
  );
};
