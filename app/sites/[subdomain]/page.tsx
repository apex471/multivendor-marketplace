'use client';

import { useParams } from 'next/navigation';
import StorefrontView from '@/components/marketplace/StorefrontView';

export default function SubdomainStorePage() {
  const params = useParams();
  const subdomain = (params?.subdomain as string) || '';
  return <StorefrontView lookup={subdomain} isSubdomain />;
}

