import React from 'react';
import ListingView from '@/components/ListingView';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Furniture for Rent & Sale in Gurgaon | Rent With You',
  description:
    'Browse verified sofas, beds, wardrobes, dining sets, appliances and full home furniture packages in Gurgaon & NCR.',
};

export default function FurniturePage() {
  return (
    <ListingView
      category="furniture"
      pageTitle="Furniture & Home Packages"
      pageSubtitle="Explore curated sofas, beds, wardrobes, appliances and full home furniture packages"
    />
  );
}
