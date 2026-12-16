import type { Metadata } from "next";
import ProfileView from "@/components/profile-view";

export const metadata: Metadata = {
  title: "Your profile",
  description: "Manage your Bookie bio, followers, and following list.",
};

export default function ProfilePage() {
  return <ProfileView own />;
}
