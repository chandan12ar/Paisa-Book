/** Starts the Health check probe as early as possible (before the database opens). */
import { installProbe } from './probe';

installProbe();
