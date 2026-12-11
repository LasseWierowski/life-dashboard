import { authServerMetadata } from "@/lib/oauth";

export const GET = () => Response.json(authServerMetadata(), { headers: { "Access-Control-Allow-Origin": "*" } });
