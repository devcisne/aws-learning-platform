import { openDatabase } from '@/server/db/connection';
import { databasePath } from '@/server/db/database-path';
import { migrateDatabase } from '@/server/db/migrate';
import { loadProjectEnv } from './load-env';

loadProjectEnv();
const filename = databasePath();

const db = openDatabase(filename);
try {
    const { appliedNow, total } = migrateDatabase(db);
    console.info(
        appliedNow === 0
            ? `${filename} is already up to date (${total} migration(s) applied).`
            : `${filename}: applied ${appliedNow} migration(s); ${total} in total.`,
    );
} finally {
    db.$client.close();
}
