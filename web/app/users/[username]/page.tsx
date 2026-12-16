import type { Metadata } from "next";
import ProfileView from "@/components/profile-view";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  return {
    title: `@${username}`,
    description: `Reader profile for @${username} on Bookie.`,
    alternates: { canonical: `/users/${username}` },
  };
}

export default async function UserProfilePage({ params }: Props) {
  const { username } = await params;
  return <ProfileView username={username} />;
}
