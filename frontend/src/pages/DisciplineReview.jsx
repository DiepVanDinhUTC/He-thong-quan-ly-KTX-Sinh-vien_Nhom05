import React from 'react';
import DisciplineManagement from '../components/DisciplineManagement';
import DashboardNavLink from '../components/DashboardNavLink';
import { useBoardWorkspace } from '../components/BoardLayout';

export default function DisciplineReview() {
  const board = useBoardWorkspace();
  return <main className={board ? '' : 'min-h-screen bg-slate-50 p-6'}>{!board && <div className="mb-5"><DashboardNavLink /></div>}<DisciplineManagement /></main>;
}
