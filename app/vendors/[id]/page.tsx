'use client';

import { useParams } from 'next/navigation';
import StorefrontView from '@/components/marketplace/StorefrontView';

export default function VendorStorePage() {
  const params = useParams();
  const vendorId = (params?.id as string) || '';
  return <StorefrontView lookup={vendorId} />;
}
