import React from 'react';
import NamedListPage from '../components/NamedListPage';

export default function Categories() {
  return (
    <NamedListPage
      title="Categories"
      noun="Category"
      path="/api/categories"
      deleteMessage="Delete this category? Transactions using it will lose their category."
    />
  );
}
