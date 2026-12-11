import { resourceMetadata } from "@/lib/oauth";

export const GET = () => Response.json(resourceMetadata(), { headers: { "Access-Control-Allow-Origin": "*" } });
