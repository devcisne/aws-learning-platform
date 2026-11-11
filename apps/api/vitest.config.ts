import ts from 'typescript';
import { defineConfig, Plugin } from 'vitest/config';

// esbuild cannot emit decorator metadata, which TypeORM entities and Nest DI rely on,
// so API sources are transpiled with the TypeScript compiler instead.
const typescriptDecoratorMetadata = (): Plugin => ({
    name: 'typescript-decorator-metadata',
    enforce: 'pre',
    transform(code, id) {
        if (!id.endsWith('.ts') || id.includes('node_modules')) {
            return null;
        }

        const { outputText, sourceMapText } = ts.transpileModule(code, {
            fileName: id,
            compilerOptions: {
                module: ts.ModuleKind.ESNext,
                target: ts.ScriptTarget.ES2023,
                experimentalDecorators: true,
                emitDecoratorMetadata: true,
                esModuleInterop: true,
                sourceMap: true,
            },
        });

        return { code: outputText, map: sourceMapText };
    },
});

export default defineConfig({
    plugins: [typescriptDecoratorMetadata()],
    esbuild: false,
    test: {
        environment: 'node',
        globals: true,
        include: ['src/**/*.{spec,test}.ts'],
        setupFiles: ['reflect-metadata'],
        coverage: { provider: 'v8' }
    }
});
