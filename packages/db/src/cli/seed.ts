import { createDatabase } from '../client.js';
import { loadDbEnv, requireDatabaseUrl } from '../env.js';
import { developmentScenarios, seedReferenceData } from '../seed/index.js';

loadDbEnv();
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run the development seed with NODE_ENV=production.');
  process.exit(1);
}
const { db, close } = createDatabase({ connectionString: requireDatabaseUrl(), max: 1 });
try {
  const result = await seedReferenceData(db);
  console.warn(`✔ Reference data: ${result.features} feature catalog entries`);
  for (const s of developmentScenarios) {
    console.warn(`… Scenario "${s.key}" (${s.description}) arrives in Phase ${s.phase}`);
  }
} finally {
  await close();
}
