# Production KOD après migration

La production utilise Docker Compose sur Proxmox et le PostgreSQL partagé existant.
Les adresses privées, configurations et secrets restent dans le coffre opérationnel.
Les buckets S3, le registre privé et le relais SMTP Scaleway restent utilisés.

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

Les services mail utilisent leur propre Compose, les mêmes versions et configurations
qu'avant la migration, ainsi que les tâches natives DKIM, routage et accusés MD2.
Le certificat applicatif et les certificats mail sont renouvelés par certbot.
L'unité `md2-mail-receipts-forward.service` conserve l'accès de coordination SQLite
au répertoire des accusés, en plus de son état propre. Une lecture SQLite en mode
`ro` nécessite aussi cet accès pour le journal WAL ; retirer ce droit bloque la collecte.

## Sauvegardes et restauration

Les deux VM ont une sauvegarde PBS quotidienne chiffrée. PostgreSQL reste couvert par
les deux dépôts pgBackRest existants. Un export chiffré de la base source a aussi été
conservé dans le bucket de sauvegarde existant, avec clé de récupération au coffre.
Une restauration de VM mail doit démarrer sans réseau ; vérifier les comptes, domaines,
fichiers et déverrouillage du disque avant toute remise en réseau.

## Infrastructure retirée

`terraform/environments/prod` décrit l'ancien ensemble Scaleway. Son plan est bloqué
par défaut : ne pas l'appliquer et ne pas exécuter `terraform destroy`, car les buckets,
le registre, le relais SMTP et leurs identités sont toujours nécessaires.

Les outils et preuves ponctuels de migration restent dans le dossier opérationnel
privé. Ne pas les réexécuter comme procédure de déploiement récurrente.
