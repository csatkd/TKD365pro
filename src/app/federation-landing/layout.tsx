import type { Metadata } from 'next';
import { federationLandingMetadata } from './metadata';

export const metadata: Metadata = federationLandingMetadata;

export default function FederationLandingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
