# Production KOD après migration

La production utilise Docker Compose sur Proxmox et le PostgreSQL partagé existant.
Les adresses privées, configurations et secrets restent dans le coffre opérationnel.
Les buckets S3 et les images immuables utilisent le projet plateforme partagé.
La messagerie utilise directement SMTP/MX depuis Proxmox ; aucun relais TEM ne reste
nécessaire dans l’ancien projet KOD.

## Déployer une version

Le workflow Deploy teste puis publie les deux images immuables. Il ne modifie plus
Kubernetes, Terraform ni l'ancienne VM mail. La promotion en production est explicite,
par SSH privé vers la VM applicative :

```sh
sudo kod-release sha256:DIGEST_WEB sha256:DIGEST_WORKER NOM_VERSION
```

Le script `promote-release.py`, installé comme `kod-release`, conserve la configuration
précédente sur le volume chiffré, vérifie la santé applicative et l'accès PostgreSQL,
puis revient aux images précédentes en cas d'échec. Il ne lance aucune migration SQL.
Une évolution de schéma exige une sauvegarde et une migration séparée, compatible
avec la version de retour arrière. Un retour d'images ne restaure pas des données.

Les services mail utilisent leur propre Compose et le routage natif des domaines.
Le certificat applicatif et les certificats mail sont renouvelés par certbot.
Les accusés MD2 sont reçus et traités directement par MD2. L'ancien collecteur KOD
est supprimé ; les 47 accusés encore conservés et les archives sont préservés dans MD2.
La tâche DKIM KOD propre à MD2 est arrêtée, en conservant les clés et DNS historiques.

## Sauvegardes et restauration

Les deux VM ont une sauvegarde PBS quotidienne chiffrée. PostgreSQL reste couvert par
les deux dépôts pgBackRest existants. Un export chiffré de la base source a aussi été
conservé dans le bucket de sauvegarde du projet plateforme, avec clé de récupération au coffre.
Une restauration de VM mail doit démarrer sans réseau ; vérifier les comptes, domaines,
fichiers et déverrouillage du disque avant toute remise en réseau.

## Infrastructure retirée

`terraform/environments/prod` décrit l'ancien ensemble Scaleway. Son plan est bloqué
par défaut : ne pas le réappliquer. Les versions historiques S3 et les états Terraform
sont archivés, chiffrés et vérifiés dans le projet plateforme ; les anciennes ressources
KOD sont retirées après vérification de la nouvelle production.

Les outils et preuves ponctuels de migration restent dans le dossier opérationnel
privé. Ne pas les réexécuter comme procédure de déploiement récurrente.
