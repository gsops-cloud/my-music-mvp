import { NextResponse, type NextRequest } from "next/server";
import { isAllowed, isConfigured, supabaseWith } from "./lib/auth";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  let loggedIn = false;

  if (isConfigured()) {
    const supabase = supabaseWith({
      getAll: () => request.cookies.getAll(),
      setAll: (items, headers) => {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    });
    const { data } = await supabase.auth.getClaims();
    loggedIn = isAllowed(data?.claims?.email);
  }

  const { pathname } = request.nextUrl;
  if (loggedIn || pathname === "/login" || pathname.startsWith("/auth/")) return response;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ detail: "Faça login para continuar." }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
