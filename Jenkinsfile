pipeline {
    agent any

    environment {
        REMOTE_DIR    = '/root/addons/Sungrow-power-plant'
        HA_SERVER     = credentials('HomeAssistantServer')
        HA_SSH_CRED   = credentials('HomeAssistantSSH')
    }

    stages {
        stage('Checkout') {
            steps {
                echo "================================================================"
                echo " 📥 CHECKOUT"
                echo " Branch  : ${env.GIT_BRANCH ?: 'main'}"
                echo " Commit  : ${env.GIT_COMMIT ?: 'N/A'}"
                echo " Job     : ${env.JOB_NAME} #${env.BUILD_NUMBER}"
                echo "================================================================"
                checkout scm
                echo "✅ Checkout complete."
            }
        }

        stage('Deploy to Home Assistant') {
            steps {
                echo "================================================================"
                echo " 🚀 DEPLOY TO HOME ASSISTANT"
                echo " Target  : ${env.HA_SERVER}"
                echo " Remote  : ${env.REMOTE_DIR}"
                echo "================================================================"
                sshagent(credentials: [env.HA_SSH_CRED]) {
                    sh """
                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"

                        echo "[INFO] Creating remote directories..."
                        ssh \$SSH_OPTS ${env.HA_SERVER} \\
                            "mkdir -p ${env.REMOTE_DIR}/server/routes ${env.REMOTE_DIR}/public"
                        echo "[OK]   Remote directories ready."

                        echo "[INFO] Copying root project files..."
                        for FILE in Dockerfile config.yaml build.yaml run.sh apparmor.txt icon.png logo.png; do
                            echo "  -> \$FILE"
                            scp \$SSH_OPTS "\$FILE" ${env.HA_SERVER}:${env.REMOTE_DIR}/\$FILE
                        done
                        echo "[OK]   Root files copied."

                        echo "[INFO] Copying server/ folder..."
                        scp \$SSH_OPTS -r server/ ${env.HA_SERVER}:${env.REMOTE_DIR}/
                        echo "[OK]   server/ copied."

                        echo "[INFO] Copying public/ folder..."
                        scp \$SSH_OPTS -r public/ ${env.HA_SERVER}:${env.REMOTE_DIR}/
                        echo "[OK]   public/ copied."

                        echo "[INFO] Fixing line endings and permissions..."
                        ssh \$SSH_OPTS ${env.HA_SERVER} \\
                            "find ${env.REMOTE_DIR} -type f \\( -name '*.sh' -o -name '*.js' -o -name '*.json' -o -name '*.yaml' -o -name '*.css' -o -name '*.html' \\) -exec sed -i 's/\\r//' {} +"
                        ssh \$SSH_OPTS ${env.HA_SERVER} \\
                            "chmod +x ${env.REMOTE_DIR}/run.sh"
                        echo "[OK]   Line endings fixed, run.sh is executable."

                        echo "[INFO] Deployment complete."
                    """
                }
                echo "✅ Deploy stage complete."
            }
        }

        stage('Reload Add-on in Home Assistant') {
            steps {
                echo "================================================================"
                echo " 🔄 RELOAD ADD-ON"
                echo " Add-on  : local_sungrow_power_plant"
                echo "================================================================"
                sshagent(credentials: [env.HA_SSH_CRED]) {
                    sh """
                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"

                        echo "[INFO] Restarting Sungrow add-on via ha CLI..."
                        ssh \$SSH_OPTS ${env.HA_SERVER} \\
                            "ha addons restart local_sungrow_power_plant || true"
                        echo "[OK]   Restart command sent."
                    """
                }
                echo "✅ Add-on reload complete."
            }
        }
    }

    post {
        success {
            echo "================================================================"
            echo " ✅ BUILD SUCCEEDED"
            echo " Job     : ${env.JOB_NAME} #${env.BUILD_NUMBER}"
            echo " URL     : ${env.BUILD_URL}"
            echo "================================================================"
        }
        failure {
            echo "================================================================"
            echo " ❌ BUILD FAILED"
            echo " Job     : ${env.JOB_NAME} #${env.BUILD_NUMBER}"
            echo " URL     : ${env.BUILD_URL}"
            echo "================================================================"
        }
        always {
            echo "--- Sending notification email ---"
            emailext(
                subject: "Build ${currentBuild.fullDisplayName} - ${currentBuild.currentResult}",
                body: """Build Details:
                - Project: ${env.JOB_NAME}
                - Build Number: ${env.BUILD_NUMBER}
                - Status: ${currentBuild.currentResult}
                - URL: ${env.BUILD_URL}""",
                to: 'jenkins@giohnnysoftware.ro'
            )
        }
    }
}
