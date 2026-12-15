'use client';

import { useParams } from 'next/navigation';
import StorefrontView from '@/components/marketplace/StorefrontView';

export default function StoreSlugPage() {
  const params = useParams();
  const id = (params?.id as string) || '';
  return <StorefrontView lookup={id} />;
}

