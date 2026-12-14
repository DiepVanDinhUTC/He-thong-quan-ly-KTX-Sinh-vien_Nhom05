/* eslint-disable react/prop-types */
import React from 'react';

export default function BrandLogo({ className = 'h-10 w-10' }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}logo.svg`}
      alt="Logo CampusLodge"
      width={64}
      height={64}
      className={`shrink-0 ${className}`}
    />
  );
}
