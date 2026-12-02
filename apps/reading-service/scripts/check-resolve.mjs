import ts from 'typescript';
import path from 'node:path';

function check(label, options) {
  const host = ts.createCompilerHost(options);
  const main = path.resolve('src/main.ts');
  const r = ts.resolveModuleName('./app.module.js', main, options, host);
  console.log(
    label,
    r.resolvedModule?.resolvedFileName ?? 'UNRESOLVED',
    r.failedLookupLocations?.slice(0, 3) ?? [],
  );
}

check('nodenext', {
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
});
check('bundler', {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
});
