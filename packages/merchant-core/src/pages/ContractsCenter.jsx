import React from 'react';
import { ContractsView } from './ContractsView';

export function ContractsCenter(props) {
  return <div className="space-y-5">
    <ContractsView {...props} />
  </div>;
}
