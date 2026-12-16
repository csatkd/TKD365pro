import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export interface ToastSourceFile {
  filePath: string;
  content: string;
}

const COMPONENT_MODULE = '@/components/ui/Toast';

function collectSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(fullPath);
    return /\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [fullPath] : [];
  });
}

function parse(filePath: string, content: string): ts.SourceFile {
  const scriptKind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, scriptKind);
}

function isComponentModuleImport(
  specifier: string,
  importerPath: string,
  componentPath: string
): boolean {
  if (specifier === COMPONENT_MODULE) return true;
  const resolved = path.resolve(path.dirname(importerPath), specifier);
  return [resolved, `${resolved}.tsx`, path.join(resolved, 'index.tsx')].includes(componentPath);
}

function propertyName(name: ts.PropertyName | ts.BindingName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return undefined;
}

function staticPropertyPath(expression: ts.Expression): { root: string; property: string } | undefined {
  if (!ts.isPropertyAccessExpression(expression) || !ts.isIdentifier(expression.expression)) return undefined;
  return { root: expression.expression.text, property: expression.name.text };
}

export function validateToastApiFiles(
  sourceFiles: ToastSourceFile[],
  componentPath: string,
  componentContent: string
): string[] {
  const errors: string[] = [];
  const component = parse(componentPath, componentContent);
  const exportedFunctions = new Set<string>();
  const toastApiProperties = new Set<string>();
  const containerProps = new Set<string>();
  let useToastHasStore = false;
  let useToastHasApi = false;

  for (const statement of component.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    )) {
      exportedFunctions.add(statement.name.text);
      if (statement.name.text === 'useToast') {
        statement.forEachChild(function visit(node) {
          if (ts.isReturnStatement(node) && node.expression && ts.isObjectLiteralExpression(node.expression)) {
            for (const property of node.expression.properties) {
              if (ts.isPropertyAssignment(property) && propertyName(property.name) === 'toasts') {
                useToastHasStore = true;
              }
              if (ts.isShorthandPropertyAssignment(property) && property.name.text === 'toasts') {
                useToastHasStore = true;
              }
              if (ts.isSpreadAssignment(property) && ts.isIdentifier(property.expression) &&
                property.expression.text === 'toastApi') {
                useToastHasApi = true;
              }
            }
          }
          node.forEachChild(visit);
        });
      }
    }
    if (ts.isVariableStatement(statement) && statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    )) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === 'toastApi' &&
          declaration.initializer && ts.isObjectLiteralExpression(declaration.initializer)) {
          for (const property of declaration.initializer.properties) {
            if (ts.isPropertyAssignment(property) || ts.isMethodDeclaration(property) ||
              ts.isShorthandPropertyAssignment(property)) {
              const name = propertyName(property.name);
              if (name) toastApiProperties.add(name);
            }
          }
        }
      }
    }
    if (ts.isInterfaceDeclaration(statement) && statement.name.text === 'ToastContainerProps') {
      for (const member of statement.members) {
        if (ts.isPropertySignature(member) && member.name) {
          const name = propertyName(member.name);
          if (name) containerProps.add(name);
        }
      }
    }
  }

  if (!exportedFunctions.has('useToast')) errors.push(`${componentPath}: useToast must be an exported function`);
  if (!exportedFunctions.has('ToastContainer')) errors.push(`${componentPath}: ToastContainer must be an exported function`);
  if (!useToastHasStore || !useToastHasApi) {
    errors.push(`${componentPath}: useToast must return toasts and spread toastApi`);
  }
  for (const required of ['toasts', 'addToast', 'removeToast']) {
    if (required === 'toasts' ? !useToastHasStore : !toastApiProperties.has(required)) {
      errors.push(`${componentPath}: useToast API is missing ${required}`);
    }
  }

  const supportedApi = new Set(['toasts', ...toastApiProperties]);
  const importedSymbols = new Map<string, 'useToast' | 'ToastContainer'>();
  const parsedSources = sourceFiles.map((file) => ({
    ...file,
    ast: parse(file.filePath, file.content),
  }));

  for (const source of parsedSources) {
    for (const statement of source.ast.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.importClause?.namedBindings || !ts.isNamedImports(statement.importClause.namedBindings)) {
        continue;
      }
      if (!isComponentModuleImport(statement.moduleSpecifier.text, source.filePath, componentPath)) continue;
      for (const specifier of statement.importClause.namedBindings.elements) {
        const imported = (specifier.propertyName ?? specifier.name).text;
        if (imported === 'useToast' || imported === 'ToastContainer') {
          importedSymbols.set(specifier.name.text, imported);
        }
      }
    }
  }

  for (const source of parsedSources) {
    const hookBindings = new Map<string, string>();
    const hookObjects = new Set<string>();
    const visitBindings = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && node.initializer && ts.isCallExpression(node.initializer) &&
        ts.isIdentifier(node.initializer.expression) &&
        importedSymbols.get(node.initializer.expression.text) === 'useToast') {
        if (ts.isObjectBindingPattern(node.name)) {
          for (const element of node.name.elements) {
            if (!element.name || !ts.isIdentifier(element.name)) continue;
            const apiName = element.propertyName ? propertyName(element.propertyName) : element.name.text;
            if (apiName) hookBindings.set(element.name.text, apiName);
          }
        } else if (ts.isIdentifier(node.name)) {
          hookObjects.add(node.name.text);
        }
      }
      node.forEachChild(visitBindings);
    };
    visitBindings(source.ast);

    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
        importedSymbols.get(node.expression.text) === 'useToast' &&
        ts.isVariableDeclaration(node.parent) && node.parent.initializer === node) {
        if (!ts.isObjectBindingPattern(node.parent.name)) {
          // Retain the non-destructured object form; member accesses are checked when passed to ToastContainer.
        } else {
          for (const element of node.parent.name.elements) {
            if (!element.name || !ts.isIdentifier(element.name)) continue;
            const apiName = element.propertyName ? propertyName(element.propertyName) : element.name.text;
            if (apiName && !supportedApi.has(apiName)) {
              errors.push(`${source.filePath}: useToast() does not export "${apiName}"`);
            }
          }
        }
      }

      const opening = ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node) ? node : undefined;
      if (opening && ts.isIdentifier(opening.tagName) &&
        importedSymbols.get(opening.tagName.text) === 'ToastContainer') {
        const attributes = new Map<string, ts.Expression | undefined>();
        for (const attribute of opening.attributes.properties) {
          if (ts.isJsxSpreadAttribute(attribute)) {
            errors.push(`${source.filePath}: ToastContainer spread props cannot be checked against its API`);
            continue;
          }
          if (!ts.isIdentifier(attribute.name)) continue;
          const name = attribute.name.text;
          if (!containerProps.has(name)) {
            errors.push(`${source.filePath}: ToastContainer does not accept "${name}"`);
          }
          const expression = attribute.initializer && ts.isJsxExpression(attribute.initializer)
            ? attribute.initializer.expression
            : undefined;
          attributes.set(name, expression);
        }

        if (attributes.has('toasts')) {
          const toastsExpression = attributes.get('toasts');
          const removeExpression = attributes.get('removeToast') ?? attributes.get('onRemove');
          if (!removeExpression) {
            errors.push(`${source.filePath}: ToastContainer with custom toasts must also receive a remove handler`);
          }
          const toastsConnected = toastsExpression && (
            (ts.isIdentifier(toastsExpression) && hookBindings.get(toastsExpression.text) === 'toasts') ||
            (staticPropertyPath(toastsExpression) &&
              hookObjects.has(staticPropertyPath(toastsExpression)!.root) &&
              staticPropertyPath(toastsExpression)!.property === 'toasts')
          );
          if (!toastsConnected) {
            errors.push(`${source.filePath}: ToastContainer toasts must come from useToast()`);
          }
          const removeConnected = removeExpression && (
            (ts.isIdentifier(removeExpression) && ['removeToast', 'remove'].includes(hookBindings.get(removeExpression.text) ?? '')) ||
            (staticPropertyPath(removeExpression) &&
              hookObjects.has(staticPropertyPath(removeExpression)!.root) &&
              ['removeToast', 'remove'].includes(staticPropertyPath(removeExpression)!.property))
          );
          if (!removeConnected) {
            errors.push(`${source.filePath}: ToastContainer remove handler must come from useToast()`);
          }
        }
      }
      node.forEachChild(visit);
    };
    visit(source.ast);
  }

  return errors;
}

export function checkToastApi(root = path.resolve(import.meta.dirname, '../..')): string[] {
  const srcDirectory = path.join(root, 'artifacts/tkd365pro/src');
  const componentPath = path.join(srcDirectory, 'components/ui/Toast.tsx');
  const sourceFiles = collectSourceFiles(srcDirectory).map((filePath) => ({
    filePath,
    content: readFileSync(filePath, 'utf8'),
  }));
  return validateToastApiFiles(
    sourceFiles,
    componentPath,
    readFileSync(componentPath, 'utf8')
  );
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isDirectExecution) {
  const errors = checkToastApi();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Toast API checks passed.');
  }
}
