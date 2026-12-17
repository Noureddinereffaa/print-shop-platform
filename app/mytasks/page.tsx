"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RedirectMyTasks() {
  const router = useRouter();
  useEffect(() => { router.replace("/impression"); }, [router]);
  return null;
}
