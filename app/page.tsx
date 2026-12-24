import { redirect } from "next/navigation";
import { isLoggedIn } from "../lib/auth";
import Player from "./player";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await isLoggedIn())) redirect("/login");
  return <Player/>;
}
