import { ConvexHttpClient } from "convex/browser";
import { config } from "./config";

let client: ConvexHttpClient | null = null;

export function getConvexClient(): ConvexHttpClient {
	if (!client) {
		client = new ConvexHttpClient(config.convexUrl);
	}
	return client;
}
