import React, { useState, useEffect } from 'react';
import type { Product } from '../types';
import { CompareContext } from './storeContexts';

export const CompareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [compareItems, setCompareItems] = useState<Product[]>(() => {
    try {
      const stored = localStorage.getItem('aura_compare');
      return stored ? (JSON.parse(stored) as Product[]) : [];
    } catch {
      return [];
    }
  });
  const [isCompareOpen, setIsCompareOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('aura_compare', JSON.stringify(compareItems));
  }, [compareItems]);

  const addToCompare = (product: Product) => {
    if (compareItems.some(item => item.id === product.id)) {
      setIsCompareOpen(true);
      return;
    }

    if (compareItems.length >= 4) {
      alert('You can compare a maximum of 4 products at a time to ensure optimal AI accuracy.');
      setIsCompareOpen(true);
      return;
    }

    setCompareItems(prev => [...prev, product]);
    setIsCompareOpen(true);
  };

  const removeFromCompare = (productId: number) => {
    setCompareItems(prev => prev.filter(item => item.id !== productId));
  };

  const clearCompare = () => {
    setCompareItems([]);
  };

  const openCompare = () => setIsCompareOpen(true);
  const closeCompare = () => setIsCompareOpen(false);

  return (
    <CompareContext.Provider value={{ compareItems, addToCompare, removeFromCompare, clearCompare, isCompareOpen, openCompare, closeCompare }}>
      {children}
    </CompareContext.Provider>
  );
};