pipeline {
    agent any

    environment {
        REMOTE_DIR = '/root/addons/Sungrow-power-plant'
    }

    stages {
        stage('Verify Credentials') {
            steps {
                withCredentials([
                    string(credentialsId: 'HomeAssistantServer', variable: 'HA_SERVER'),
                    usernamePassword(credentialsId: 'HomeAssistantSSH', usernameVariable: 'HA_USER', passwordVariable: 'HA_PASS')
                ]) {
                    sh """
                        echo "================================================================"
                        echo " 🔍 VERIFY CREDENTIALS"
                        echo "================================================================"
                        echo " HA_SERVER : \$HA_SERVER"
                        echo " HA_USER   : \$HA_USER"
                        echo " HA_PASS   : [set=\$([ -n \"\$HA_PASS\" ] && echo YES || echo NO)]"
                        echo "================================================================"
                    """
                }
            }
        }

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
                withCredentials([
                    string(credentialsId: 'HomeAssistantServer', variable: 'HA_SERVER'),
                    usernamePassword(credentialsId: 'HomeAssistantSSH', usernameVariable: 'HA_USER', passwordVariable: 'HA_PASS')
                ]) {
                    sh """
                        echo "================================================================"
                        echo " 🚀 DEPLOY TO HOME ASSISTANT"
                        echo " Target  : \$HA_SERVER"
                        echo " Remote  : ${env.REMOTE_DIR}"
                        echo "================================================================"

                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"
                        export SSHPASS=\$HA_PASS

                        # Install sshpass if missing
                        if ! command -v sshpass &>/dev/null; then
                            echo "[INFO] Installing sshpass..."
                            apt-get install -y sshpass 2>/dev/null || apk add --no-cache sshpass 2>/dev/null || yum install -y sshpass 2>/dev/null || true
                        fi
                        echo "[OK]   sshpass: \$(sshpass -V 2>&1 | head -1)"

                        echo "[INFO] Creating remote directories..."
                        sshpass -e ssh \$SSH_OPTS \$HA_USER@\$HA_SERVER \
                            "mkdir -p ${env.REMOTE_DIR}/server/routes ${env.REMOTE_DIR}/public"
                        echo "[OK]   Remote directories ready."

                        echo "[INFO] Copying root project files..."
                        for FILE in Dockerfile config.yaml build.yaml run.sh apparmor.txt icon.png logo.png; do
                            echo "  -> \$FILE"
                            sshpass -e scp \$SSH_OPTS "\$FILE" \$HA_USER@\$HA_SERVER:${env.REMOTE_DIR}/\$FILE
                        done
                        echo "[OK]   Root files copied."

                        echo "[INFO] Copying server/ folder..."
                        sshpass -e scp \$SSH_OPTS -r server/ \$HA_USER@\$HA_SERVER:${env.REMOTE_DIR}/
                        echo "[OK]   server/ copied."

                        echo "[INFO] Copying public/ folder..."
                        sshpass -e scp \$SSH_OPTS -r public/ \$HA_USER@\$HA_SERVER:${env.REMOTE_DIR}/
                        echo "[OK]   public/ copied."

                        echo "[INFO] Fixing line endings and permissions..."
                        sshpass -e ssh \$SSH_OPTS \$HA_USER@\$HA_SERVER \
                            "find ${env.REMOTE_DIR} -type f \\( -name '*.sh' -o -name '*.js' -o -name '*.json' -o -name '*.yaml' -o -name '*.css' -o -name '*.html' \\) -exec sed -i 's/\\r//' {} +"
                        sshpass -e ssh \$SSH_OPTS \$HA_USER@\$HA_SERVER \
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
                withCredentials([
                    string(credentialsId: 'HomeAssistantServer', variable: 'HA_SERVER'),
                    usernamePassword(credentialsId: 'HomeAssistantSSH', usernameVariable: 'HA_USER', passwordVariable: 'HA_PASS')
                ]) {
                    sh """
                        echo "================================================================"
                        echo " 🔄 RELOAD ADD-ON"
                        echo " Add-on  : local_sungrow_power_plant"
                        echo "================================================================"

                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"
                        export SSHPASS=\$HA_PASS

                        echo "[INFO] Restarting Sungrow add-on via ha CLI..."
                        sshpass -e ssh \$SSH_OPTS \$HA_USER@\$HA_SERVER \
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
