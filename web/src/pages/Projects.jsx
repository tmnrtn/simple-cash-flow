import React from 'react';
import NamedListPage from '../components/NamedListPage';

export default function Projects() {
  return (
    <NamedListPage
      title="Projects"
      noun="Project"
      path="/api/projects"
      deleteMessage="Delete this project? Transactions using it will lose their project association."
    />
  );
}
