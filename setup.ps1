# setup.ps1 - Script de configuration automatique pour Windows
Write-Host "🚀 Configuration de PDF Intelligence MCP Demo" -ForegroundColor Cyan
Write-Host ""

# Vérifier si Node.js est installé
try {
    $nodeVersion = node --version
    Write-Host "✅ Node.js trouvé: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Node.js n'est pas installé!" -ForegroundColor Red
    Write-Host "Veuillez installer Node.js depuis https://nodejs.org" -ForegroundColor Yellow
    exit 1
}

# Nettoyer l'installation précédente
Write-Host "🧹 Nettoyage..." -ForegroundColor Yellow
Remove-Item -Path "node_modules" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "package-lock.json" -Force -ErrorAction SilentlyContinue

# Créer le package.json minimal
Write-Host "📦 Création de package.json..." -ForegroundColor Yellow
@'
{
  "name": "pdf-intelligence-demo",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node app.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1"
  }
}
'@ | Out-File -FilePath "package.json" -Encoding UTF8

# Créer l'application
Write-Host "💻 Création de l'application..." -ForegroundColor Yellow
@'
// app.js - Application de démonstration MCP
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

app.get('/', (req, res) => {
  res.send(`
<!DOCTYPE html>
<html>
<head>
    <title>PDF Intelligence MCP</title>
    <style>
        body { font-family: Arial; background: linear-gradient(135deg, #1e3c72, #2a5298); color: white; padding: 50px; text-align: center; }
        .container { max-width: 800px; margin: 0 auto; }
        h1 { font-size: 3em; margin-bottom: 20px; }
        .button { background: #4ecdc4; color: white; padding: 15px 30px; border: none; border-radius: 25px; font-size: 18px; cursor: pointer; margin: 10px; }
        .button:hover { background: #45b7b8; }
        .status { background: rgba(255,255,255,0.1); padding: 20px; border-radius: 10px; margin: 20px 0; }
    </style>
</head>
<body>
    <div class="container">
        <h1>🚀 PDF Intelligence Assistant</h1>
        <p>Démonstration du Model Context Protocol</p>
        <div class="status">
            <h3>Services MCP simulés</h3>
            <p>✅ Document Intelligence: OK</p>
            <p>✅ OpenAI: OK</p>
            <p>✅ Storage: OK</p>
        </div>
        <button class="button" onclick="alert('Demo MCP fonctionnelle!')">Tester la connexion</button>
    </div>
</body>
</html>
  `);
});

app.post('/api/process-document', (req, res) => {
  setTimeout(() => {
    res.json({
      success: true,
      message: "Document traité avec succès",
      documentContent: "Contenu simulé du document",
      summary: "Résumé: Document de test traité via MCP"
    });
  }, 1000);
});

const port = 3000;
app.listen(port, () => {
  console.log(`✅ Serveur démarré sur http://localhost:${port}`);
});
'@ | Out-File -FilePath "app.js" -Encoding UTF8

# Installer les dépendances
Write-Host "📥 Installation des dépendances..." -ForegroundColor Yellow
npm install

Write-Host ""
Write-Host "✅ Installation terminée!" -ForegroundColor Green
Write-Host ""
Write-Host "Pour démarrer l'application:" -ForegroundColor Cyan
Write-Host "  npm start" -ForegroundColor Yellow
Write-Host ""
Write-Host "Puis ouvrez http://localhost:3000 dans votre navigateur" -ForegroundColor Cyan