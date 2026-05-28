pipeline {
    agent any

    environment {
        REMOTE_DIR = '/root/addons/Sungrow-power-plant'
    }

    triggers {
        githubPush()
    }

    stages {
        stage('Checkout') {
            steps {
                withCredentials([string(credentialsId: 'Sungrow-power-plant-github-webhook', variable: 'GITHUB_TOKEN')]) {
                    checkout([
                        $class: 'GitSCM',
                        branches: [[name: '*/main']],
                        userRemoteConfigs: [[
                            url: 'https://github.com/GIOhnny/Sungrow-power-plant.git',
                            credentialsId: 'Sungrow-power-plant-github-webhook'
                        ]]
                    ])
                }
            }
        }

        stage('Deploy to Home Assistant') {
            steps {
                sshagent(credentials: ["${env.HomeAssistantSSH}"]) {
                    sh """
                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"

                        echo "[INFO] Creating remote directories..."
                        ssh \$SSH_OPTS ${env.HomeAssistantServer} \\
                            "mkdir -p ${REMOTE_DIR}/server/routes ${REMOTE_DIR}/public"

                        echo "[INFO] Copying root project files..."
                        for FILE in Dockerfile config.yaml build.yaml run.sh apparmor.txt icon.png logo.png; do
                            echo "  -> \$FILE"
                            scp \$SSH_OPTS "\$FILE" ${env.HomeAssistantServer}:${REMOTE_DIR}/\$FILE
                        done

                        echo "[INFO] Copying server/ folder..."
                        scp \$SSH_OPTS -r server/ ${env.HomeAssistantServer}:${REMOTE_DIR}/

                        echo "[INFO] Copying public/ folder..."
                        scp \$SSH_OPTS -r public/ ${env.HomeAssistantServer}:${REMOTE_DIR}/

                        echo "[INFO] Fixing line endings and permissions..."
                        ssh \$SSH_OPTS ${env.HomeAssistantServer} \\
                            "find ${REMOTE_DIR} -type f \\( -name '*.sh' -o -name '*.js' -o -name '*.json' -o -name '*.yaml' -o -name '*.css' -o -name '*.html' \\) -exec sed -i 's/\\r//' {} +"
                        ssh \$SSH_OPTS ${env.HomeAssistantServer} \\
                            "chmod +x ${REMOTE_DIR}/run.sh"

                        echo "[INFO] Deployment complete."
                    """
                }
            }
        }

        stage('Reload Add-on in Home Assistant') {
            steps {
                sshagent(credentials: ["${env.HomeAssistantSSH}"]) {
                    sh """
                        SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"

                        echo "[INFO] Restarting Sungrow add-on via ha CLI..."
                        ssh \$SSH_OPTS ${env.HomeAssistantServer} \\
                            "ha addons restart local_sungrow_power_plant || true"
                    """
                }
            }
        }
    }

    post {
        always {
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
